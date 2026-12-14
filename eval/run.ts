import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { AgentChatSession } from "../src/app/chat/index.js";
import { resolveAppConfig } from "../src/app/config/index.js";
import { createActiveProvider } from "../src/app/providers.js";
import { createConfiguredTools } from "../src/app/tools.js";
import type { AgentLoopEvent } from "../src/core/agent-loop/index.js";
import type {
  LlmProvider,
  LlmRequest,
  LlmResult,
} from "../src/core/llm/index.js";
import { classifyQuestion } from "../src/core/runtime/index.js";
import type { QuestionKind } from "../src/core/runtime/index.js";
import type { AgentTool } from "../src/core/tools/index.js";
import { EVAL_CASES, type EvalCase } from "./cases.js";

type EvalMode = "mock" | "live";

interface EvalOptions {
  readonly mode: EvalMode;
  readonly limit?: number;
  readonly caseId?: string;
  readonly out?: string;
}

interface EvalCheck {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

interface EvalCaseResult {
  readonly id: string;
  readonly category: string;
  readonly question: string;
  readonly expectedBehavior: string;
  readonly questionKind: QuestionKind;
  readonly output: string;
  readonly durationMs: number;
  readonly steps: number;
  readonly modelCalls: number;
  readonly executedSearches: number;
  readonly blockedSearches: number;
  readonly fetchCalls: number;
  readonly candidateUrls: number;
  readonly finalization: boolean;
  readonly finalizationReason: string | null;
  readonly finalizationClean: boolean;
  readonly finalizationEvidenceSources: number;
  readonly checks: readonly EvalCheck[];
}

interface EvalReport {
  readonly mode: EvalMode;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly summary: {
    readonly cases: number;
    readonly checks: number;
    readonly passed: number;
    readonly failed: number;
    readonly finalizations: number;
    readonly averageExecutedSearches: number;
    readonly averageCandidateUrls: number;
  };
  readonly failedChecks: readonly {
    readonly caseId: string;
    readonly check: string;
    readonly detail: string;
  }[];
  readonly cases: readonly EvalCaseResult[];
}

const EXPECTED_SEARCH_CALLS: Readonly<Record<QuestionKind, number>> = {
  direct: 8,
  fresh: 8,
  meme: 10,
  research: 10,
  resource: 8,
};

const SOFT_SOURCE_LIMIT = 20;
const CANDIDATE_URL_LIMIT = 80;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseRecord(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.href;
  } catch {
    return url;
  }
}

function fixtureTools(evalCase: EvalCase): AgentTool[] {
  const searches = new Map(
    evalCase.searches.map((fixture) => [fixture.query, fixture]),
  );
  const fetches = new Map(
    (evalCase.fetches ?? []).map((fixture) => [
      normalizeUrl(fixture.url),
      fixture,
    ]),
  );

  return [
    {
      name: "web-search",
      description: "评测用固定搜索工具",
      category: "search",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string" },
        },
        required: ["query"],
      },
      execute: async (input) => {
        const query = typeof input.query === "string" ? input.query : "";
        const fixture = searches.get(query);
        const results = (fixture?.results ?? []).map((result, index) => ({
          source: {
            id: `src_${index}`,
            url: result.url,
            title: result.title,
            publishedAt: "2026-01-01T00:00:00.000Z",
            text: result.snippet,
          },
          snippet: result.snippet,
          summary: result.snippet,
          siteName: "eval.example",
          rankScore: 1,
          authority: 0.8,
          hasContent: result.hasContent ?? false,
        }));

        return {
          providerId: "eval-mock",
          query,
          results,
          filteredCount: 0,
        };
      },
    },
    {
      name: "web-fetch",
      description: "评测用固定抓取工具",
      category: "retrieval",
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string" },
        },
        required: ["url"],
      },
      execute: async (input) => {
        const url = typeof input.url === "string" ? input.url : "";
        const fixture = fetches.get(normalizeUrl(url));

        if (fixture === undefined) {
          return {
            ok: false,
            url,
            errorType: "fixture_not_found",
            message: `没有为 ${url} 准备抓取样本。`,
          };
        }

        return {
          ok: true,
          providerId: "eval-mock",
          url: fixture.url,
          title: fixture.title,
          content: fixture.content,
          totalCharacters: fixture.content.length,
          truncated: false,
          source: {
            id: "fetch_source",
            url: fixture.url,
            title: fixture.title,
            publishedAt: "2026-01-01T00:00:00.000Z",
          },
        };
      },
    },
  ];
}

class ScriptedProvider implements LlmProvider {
  readonly finalizationRequests: LlmRequest[] = [];
  readonly model = "eval-mock";
  readonly #evalCase: EvalCase;
  #searchIndex = 0;
  #fetchIndex = 0;
  #callId = 0;

  constructor(evalCase: EvalCase) {
    this.#evalCase = evalCase;
  }

  async complete(request: LlmRequest): Promise<LlmResult> {
    if (request.tools === undefined) {
      this.finalizationRequests.push(request);
      return {
        model: this.model,
        content: this.#evalCase.answer,
        finishReason: "stop",
      };
    }

    const searchFixture = this.#evalCase.searches[this.#searchIndex];

    if (searchFixture !== undefined) {
      this.#searchIndex += 1;
      this.#callId += 1;
      return {
        model: this.model,
        content: "",
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: `call-${this.#callId}`,
            name: "web-search",
            arguments: { query: searchFixture.query },
          },
        ],
      };
    }

    const fetchFixture = this.#evalCase.fetches?.[this.#fetchIndex];

    if (fetchFixture !== undefined) {
      this.#fetchIndex += 1;
      this.#callId += 1;
      return {
        model: this.model,
        content: "",
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: `call-${this.#callId}`,
            name: "web-fetch",
            arguments: { url: fetchFixture.url },
          },
        ],
      };
    }

    return {
      model: this.model,
      content: this.#evalCase.answer,
      finishReason: "stop",
    };
  }
}

interface CaseSession {
  readonly session: AgentChatSession;
  readonly finalizationRequests: readonly LlmRequest[];
}

function createMockSession(evalCase: EvalCase): CaseSession {
  const provider = new ScriptedProvider(evalCase);
  const session = new AgentChatSession({
    provider,
    providerLabel: "Eval mock",
    model: provider.model,
    systemPrompt: "评测模式：按脚本调用工具并根据已有资料回答。",
    tools: fixtureTools(evalCase),
    maxSteps: 14,
    maxToolCalls: 40,
    maxTokens: 500_000,
    finalizationReserveTokens: 50_000,
    maxSources: SOFT_SOURCE_LIMIT,
    maxCandidateUrls: CANDIDATE_URL_LIMIT,
  });

  return { session, finalizationRequests: provider.finalizationRequests };
}

function createLiveSession(): CaseSession {
  const config = resolveAppConfig([], {
    colorSupported: false,
  }).config;

  if (!config.webSearch && !config.webFetch) {
    throw new Error(
      "live 模式需要配置可用的搜索或抓取 API Key。",
    );
  }

  const active = createActiveProvider({
    provider: config.provider,
    ...(config.model === undefined ? {} : { model: config.model }),
  });
  const finalizationRequests: LlmRequest[] = [];
  const provider: LlmProvider = {
    complete: async (request, signal) => {
      if (request.tools === undefined) {
        finalizationRequests.push(request);
      }
      return active.provider.complete(request, signal);
    },
  };
  const session = new AgentChatSession({
    provider,
    providerLabel: active.label,
    model: active.model,
    systemPrompt: config.systemPrompt,
    tools: createConfiguredTools(config),
    maxSteps: config.maxSteps,
    maxToolCalls: config.maxToolCalls,
    maxTokens: config.maxTokens,
    finalizationReserveTokens: config.finalizationReserveTokens,
    maxSources: config.maxSources,
    maxCandidateUrls: config.maxCandidateUrls,
    temperature: config.temperature,
    ...(config.maxOutputTokens === undefined
      ? {}
      : { maxOutputTokens: config.maxOutputTokens }),
  });

  return { session, finalizationRequests };
}

function toolMessages(messages: readonly { role: string; name?: string; content: string }[]) {
  return messages.filter(
    (message) => message.role === "tool" && message.name === "web-search",
  );
}

function candidateUrls(
  messages: readonly { role: string; name?: string; content: string }[],
): string[] {
  const urls = new Set<string>();

  for (const message of toolMessages(messages)) {
    const payload = parseRecord(message.content);
    const results = payload?.results;

    if (!Array.isArray(results)) {
      continue;
    }

    for (const item of results) {
      if (!isRecord(item)) {
        continue;
      }

      const source = isRecord(item.source) ? item.source : undefined;
      const url =
        typeof item.url === "string"
          ? item.url
          : typeof source?.url === "string"
            ? source.url
            : "";

      if (url.length > 0) {
        urls.add(normalizeUrl(url));
      }
    }
  }

  return [...urls];
}

function blockedSearchCount(
  messages: readonly { role: string; name?: string; content: string }[],
): number {
  let count = 0;

  for (const message of toolMessages(messages)) {
    const payload = parseRecord(message.content);

    if (payload?.ok === false && typeof payload.errorType === "string") {
      count += 1;
    }
  }

  return count;
}

function finalizationPrompt(request: LlmRequest | undefined): string {
  return (
    request?.messages.find((message) => message.role === "user")?.content ?? ""
  );
}

function countEvidenceSources(prompt: string): number {
  return [...prompt.matchAll(/\[来源\s+\d+\]/gu)].length;
}

function checksFor(
  evalCase: EvalCase,
  result: Omit<EvalCaseResult, "checks">,
): EvalCheck[] {
  const expectedSearchCalls =
    EXPECTED_SEARCH_CALLS[result.questionKind];
  const hasCandidates = result.candidateUrls > 0;
  const checks: EvalCheck[] = [
    {
      name: "answer-present",
      ok: result.output.trim().length > 0,
      detail: `${result.output.trim().length} chars`,
    },
    {
      name: "search-budget",
      ok: result.executedSearches <= expectedSearchCalls,
      detail: `${result.executedSearches} executed / ${expectedSearchCalls} allowed (${result.questionKind})`,
    },
    {
      name: "candidate-cap",
      ok: result.candidateUrls <= CANDIDATE_URL_LIMIT,
      detail: `${result.candidateUrls} unique URLs / ${CANDIDATE_URL_LIMIT}`,
    },
  ];

  if (evalCase.expectedStop === undefined) {
    checks.push({
      name: "stop-expected",
      ok: !result.finalization,
      detail: result.finalization
        ? `unexpected finalization: ${result.finalizationReason ?? "unknown"}`
        : "normal answer",
    });
  } else {
    checks.push({
      name: "stop-expected",
      ok:
        result.finalization &&
        (result.finalizationReason ?? "").includes(evalCase.expectedStop),
      detail: `reason=${result.finalizationReason ?? "none"}; expected to contain “${evalCase.expectedStop}”`,
    });
  }

  if (result.finalization) {
    checks.push({
      name: "finalization-clean",
      ok: result.finalizationClean,
      detail: result.finalizationClean
        ? "system + user only"
        : "finalization request contains tool messages or tool calls",
    });

    checks.push({
      name: "finalization-source-cap",
      ok: result.finalizationEvidenceSources <= SOFT_SOURCE_LIMIT,
      detail: `${result.finalizationEvidenceSources} evidence sources / ${SOFT_SOURCE_LIMIT}`,
    });

    if (hasCandidates) {
      checks.push({
        name: "finalization-has-evidence",
        ok: result.finalizationEvidenceSources > 0,
        detail: `${result.finalizationEvidenceSources} structured evidence sources`,
      });
    }
  }

  if (evalCase.category === "no-result") {
    checks.push({
      name: "graceful-no-result",
      ok: /未能确认|没有找到|无法|不确定|没有可靠/u.test(result.output),
      detail: "answer should state that no reliable source was found",
    });
  }

  if (evalCase.category === "resource") {
    checks.push({
      name: "resource-link",
      ok: /https?:\/\//u.test(result.output),
      detail: "answer should include a link when a resource exists",
    });
  }

  return checks;
}

async function runMockCase(evalCase: EvalCase): Promise<EvalCaseResult> {
  const events: AgentLoopEvent[] = [];
  const startedAt = Date.now();
  const { session, finalizationRequests } = createMockSession(evalCase);
  const output = await session.send(evalCase.question, {
    onEvent: (event) => events.push(event),
  });
  const durationMs = Date.now() - startedAt;
  return summarizeCase(evalCase, {
    events,
    finalizationRequests,
    output,
    durationMs,
    messages: session.messages,
  });
}

async function runLiveCase(evalCase: EvalCase): Promise<EvalCaseResult> {
  const events: AgentLoopEvent[] = [];
  const startedAt = Date.now();
  const { session, finalizationRequests } = createLiveSession();
  const output = await session.send(evalCase.question, {
    onEvent: (event) => events.push(event),
  });
  const durationMs = Date.now() - startedAt;
  return summarizeCase(evalCase, {
    events,
    finalizationRequests,
    output,
    durationMs,
    messages: session.messages,
  });
}

function summarizeCase(
  evalCase: EvalCase,
  input: {
    readonly events: readonly AgentLoopEvent[];
    readonly finalizationRequests: readonly LlmRequest[];
    readonly output: string;
    readonly durationMs: number;
    readonly messages: readonly {
      readonly role: string;
      readonly name?: string;
      readonly content: string;
    }[];
  },
): EvalCaseResult {
  const finalizationEvent = input.events.find(
    (event) => event.type === "finalization-start",
  );
  const finalizationReason =
    finalizationEvent?.type === "finalization-start"
      ? finalizationEvent.reason
      : null;
  const finalRequest = input.finalizationRequests.at(-1);
  const finalizationClean =
    finalRequest === undefined ||
    (finalRequest.tools === undefined &&
      finalRequest.messages.every(
        (message) =>
          message.role !== "tool" &&
          (message.toolCalls?.length ?? 0) === 0,
      ));
  const prompt = finalizationPrompt(finalRequest);
  const urls = candidateUrls(input.messages);
  const base: Omit<EvalCaseResult, "checks"> = {
    id: evalCase.id,
    category: evalCase.category,
    question: evalCase.question,
    expectedBehavior: evalCase.expectedBehavior,
    questionKind: classifyQuestion(evalCase.question).kind,
    output: input.output,
    durationMs: input.durationMs,
    steps: input.events.filter((event) => event.type === "step-start").length,
    modelCalls: input.events.filter((event) => event.type === "model-end")
      .length,
    executedSearches: input.events.filter(
      (event) =>
        event.type === "tool-end" && event.call.name === "web-search",
    ).length,
    blockedSearches: blockedSearchCount(input.messages),
    fetchCalls: input.events.filter(
      (event) =>
        event.type === "tool-end" && event.call.name === "web-fetch",
    ).length,
    candidateUrls: urls.length,
    finalization: finalizationEvent !== undefined,
    finalizationReason,
    finalizationClean,
    finalizationEvidenceSources: countEvidenceSources(prompt),
  };

  return { ...base, checks: checksFor(evalCase, base) };
}

function parseOptions(argv: readonly string[]): EvalOptions {
  let mode: EvalMode = "mock";
  let limit: number | undefined;
  let caseId: string | undefined;
  let out: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = argv[index + 1];

    if (argument === "--mode") {
      if (value !== "mock" && value !== "live") {
        throw new Error("--mode 必须是 mock 或 live。");
      }
      mode = value;
      index += 1;
      continue;
    }

    if (argument === "--limit") {
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new Error("--limit 必须是非负整数。");
      }
      limit = parsed;
      index += 1;
      continue;
    }

    if (argument === "--case") {
      if (value === undefined) {
        throw new Error("--case 缺少用例 ID。");
      }
      caseId = value;
      index += 1;
      continue;
    }

    if (argument === "--out") {
      if (value === undefined) {
        throw new Error("--out 缺少输出路径。");
      }
      out = value;
      index += 1;
      continue;
    }

    throw new Error(`未知参数：${argument}`);
  }

  return {
    mode,
    ...(limit === undefined ? {} : { limit }),
    ...(caseId === undefined ? {} : { caseId }),
    ...(out === undefined ? {} : { out }),
  };
}

function reportPath(options: EvalOptions): string {
  return resolve(
    process.cwd(),
    options.out ?? `eval/results/${options.mode}-latest.json`,
  );
}

function printReport(report: EvalReport, path: string): void {
  process.stdout.write(
    [
      `eval mode: ${report.mode}`,
      `cases ${report.summary.cases} | checks ${report.summary.passed} passed, ${report.summary.failed} failed`,
      `finalizations ${report.summary.finalizations} | avg searches ${report.summary.averageExecutedSearches.toFixed(2)} | avg candidates ${report.summary.averageCandidateUrls.toFixed(1)}`,
      "",
      ...(report.failedChecks.length === 0
        ? ["all checks passed"]
        : report.failedChecks.map(
            (failure) =>
              `FAIL ${failure.caseId} ${failure.check}: ${failure.detail}`,
          )),
      "",
      `wrote ${path}`,
      "",
    ].join("\n"),
  );
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const selected = options.caseId
    ? EVAL_CASES.filter((evalCase) => evalCase.id === options.caseId)
    : EVAL_CASES;

  if (selected.length === 0) {
    throw new Error(`没有找到评测用例：${options.caseId ?? ""}`);
  }

  const defaultLimit = options.mode === "live" ? 5 : 0;
  const limit = options.limit ?? defaultLimit;
  const cases =
    limit > 0 ? selected.slice(0, limit) : selected;
  const startedAt = new Date();
  const startedMs = Date.now();
  const results: EvalCaseResult[] = [];

  for (const evalCase of cases) {
    process.stdout.write(`running ${evalCase.id}... `);
    const result =
      options.mode === "mock"
        ? await runMockCase(evalCase)
        : await runLiveCase(evalCase);
    results.push(result);
    const failed = result.checks.filter((check) => !check.ok).length;
    process.stdout.write(
      `${failed === 0 ? "ok" : `${failed} failed`} (${result.durationMs}ms)\n`,
    );
  }

  const failedChecks = results.flatMap((result) =>
    result.checks
      .filter((check) => !check.ok)
      .map((check) => ({
        caseId: result.id,
        check: check.name,
        detail: check.detail,
      })),
  );
  const checkCount = results.reduce(
    (total, result) => total + result.checks.length,
    0,
  );
  const report: EvalReport = {
    mode: options.mode,
    startedAt: startedAt.toISOString(),
    durationMs: Date.now() - startedMs,
    summary: {
      cases: results.length,
      checks: checkCount,
      passed: checkCount - failedChecks.length,
      failed: failedChecks.length,
      finalizations: results.filter((result) => result.finalization).length,
      averageExecutedSearches:
        results.length === 0
          ? 0
          : results.reduce(
              (total, result) => total + result.executedSearches,
              0,
            ) / results.length,
      averageCandidateUrls:
        results.length === 0
          ? 0
          : results.reduce(
              (total, result) => total + result.candidateUrls,
              0,
            ) / results.length,
    },
    failedChecks,
    cases: results,
  };
  const path = reportPath(options);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  printReport(report, path);
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.stack ?? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});