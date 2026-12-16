import type { AgentToolGuard } from "../core/tools/index.js";
import { extractCutoffDate } from "../core/runtime/index.js";
import { createEvidenceCompletion } from "./evidence-completion.js";
import { createEvidenceCoverage } from "./evidence-coverage.js";

export interface ResearchGuardOptions {
  readonly initialSearchCalls?: number;
  readonly maxSearchCalls?: number;
  readonly progressSearchBonus?: number;
  readonly maxBlockedCalls?: number;
  readonly maxConsecutiveNoProgress?: number;
  readonly similarityThreshold?: number;
  readonly maxCandidateUrls?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

function searchQuery(call: {
  readonly arguments: Readonly<Record<string, unknown>>;
}): string {
  return typeof call.arguments.query === "string"
    ? call.arguments.query.trim()
    : "";
}

function extractQuotedAnchors(question: string): string[] {
  return [...question.matchAll(/[“"「『']([^”"」』']{2,30})[”"」』']/gu)].flatMap(
    (match) => (match[1] === undefined ? [] : [match[1].trim()]),
  );
}

function stripTimeScopePrefix(value: string): string {
  return value
    .replace(/^(?:截至|截止到|截止至|截止)\s*[^，,。；;:：]*[，,。；;:：]\s*/u, "")
    .replace(
      /^(?:截至|截止到|截止至|截止)\s*\d{4}\s*(?:年|[-/.])\s*\d{1,2}\s*(?:月|[-/.])\s*\d{1,2}\s*[日号]?\s*/u,
      "",
    )
    .replace(/^的\s*/u, "");
}

function extractAnchors(question: string): string[] {
  const quoted = extractQuotedAnchors(question);
  if (quoted.length > 0) {
    return [...new Set(quoted)];
  }

  const normalized = stripTimeScopePrefix(
    question
      .trim()
      .replace(/^(?:请问|问一下|我想知道|你知道)\s*/u, ""),
  );
  const chinese = /^(.{2,40}?)(?:在网络上|在网上|在互联网上|是什么|是谁|指谁|是什么意思|什么意思|什么梗|的梗|怎么火|为什么火)/u.exec(
    normalized,
  )?.[1]?.trim();
  const english = /^(?:who is|what is|what does)\s+(.{2,40}?)(?:\?|$)/iu.exec(
    normalized,
  )?.[1]?.trim();
  const anchor = chinese ?? english;

  return anchor === undefined || anchor.length === 0 ? [] : [anchor];
}

function characterBigrams(value: string): Set<string> {
  const characters = [...value];
  if (characters.length < 2) {
    return new Set(characters);
  }

  return new Set(
    characters.slice(0, -1).map(
      (character, index) => `${character}${characters[index + 1] ?? ""}`,
    ),
  );
}

function similarity(left: string, right: string): number {
  const leftBigrams = characterBigrams(normalize(left));
  const rightBigrams = characterBigrams(normalize(right));

  if (leftBigrams.size === 0 || rightBigrams.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const value of leftBigrams) {
    if (rightBigrams.has(value)) {
      intersection += 1;
    }
  }
  return intersection / (leftBigrams.size + rightBigrams.size - intersection);
}

function searchResultUrls(output: unknown): string[] {
  if (!isRecord(output) || !Array.isArray(output.results)) {
    return [];
  }

  return output.results.flatMap((item) => {
    if (!isRecord(item) || !isRecord(item.source)) {
      return [];
    }
    return typeof item.source.url === "string" ? [item.source.url] : [];
  });
}

function searchResultText(output: unknown): string[] {
  if (!isRecord(output) || !Array.isArray(output.results)) {
    return [];
  }

  const parts: string[] = [];
  for (const item of output.results) {
    if (!isRecord(item)) {
      continue;
    }
    if (typeof item.snippet === "string") {
      parts.push(item.snippet);
    }
    if (typeof item.summary === "string") {
      parts.push(item.summary);
    }
    if (isRecord(item.source) && typeof item.source.title === "string") {
      parts.push(item.source.title);
    }
  }
  return parts;
}

function fetchResultText(output: unknown): string[] {
  if (!isRecord(output)) {
    return [];
  }

  const parts: string[] = [];
  if (typeof output.title === "string") {
    parts.push(output.title);
  }
  if (typeof output.content === "string") {
    parts.push(output.content.slice(0, 12_000));
  }
  if (
    isRecord(output.source) &&
    typeof output.source.title === "string"
  ) {
    parts.push(output.source.title);
  }
  return parts;
}

function isHanTerm(value: string): boolean {
  return /^\p{Script=Han}+$/u.test(value);
}

function queryEvidenceFacets(query: string): string {
  const facets = new Set<string>();
  if (/\d{4}\s*(?:年|[-/.])\s*\d{1,2}/u.test(query)) {
    facets.add("date");
  }
  if (/快照|snapshot/iu.test(query)) {
    facets.add("snapshot");
  }
  if (
    /存档|归档|页面历史|历史页面|历史版本|网页存档|web\s*archive|wayback|cache|缓存/iu.test(
      query,
    )
  ) {
    facets.add("archive");
  }
  if (/历史版本|历史页面|页面历史|版本历史|version\s*history/iu.test(query)) {
    facets.add("history");
  }
  if (/实时|当前|最新|live|current/iu.test(query)) {
    facets.add("live");
  }
  return [...facets].sort().join(",");
}

export function createResearchGuard(
  originalQuestion: string,
  options: ResearchGuardOptions = {},
): AgentToolGuard {
  const rawAnchors = extractAnchors(originalQuestion);
  const anchors = rawAnchors.map(normalize);
  const cutoffDate = extractCutoffDate(originalQuestion);
  const maxSearchCalls = options.maxSearchCalls ?? 8;
  const progressSearchBonus = Math.max(0, options.progressSearchBonus ?? 1);
  const initialSearchCalls = Math.min(
    Math.max(0, options.initialSearchCalls ?? maxSearchCalls),
    maxSearchCalls,
  );
  let searchAllowance = initialSearchCalls;
  const evidence = createEvidenceCompletion(originalQuestion);
  const coverage = createEvidenceCoverage(originalQuestion, {
    anchors: rawAnchors,
  });
  const maxBlockedCalls = options.maxBlockedCalls ?? 4;
  const maxConsecutiveNoProgress =
    options.maxConsecutiveNoProgress ?? 2;
  const similarityThreshold = options.similarityThreshold ?? 0.9;
  const maxCandidateUrls = options.maxCandidateUrls ?? 80;
  const seenQueries: string[] = [];
  const seenUrls = new Set<string>();
  const maxDiscoveredText = 200_000;
  let discoveredText = "";
  let executedSearchCalls = 0;
  let blockedCalls = 0;
  let consecutiveNoProgress = 0;

  const rememberDiscoveredText = (
    callName: string,
    output: unknown,
  ): void => {
    const parts =
      callName === "web-search"
        ? searchResultText(output)
        : callName === "web-fetch"
          ? fetchResultText(output)
          : [];
    const normalized = parts
      .map((part) => normalize(part))
      .filter((part) => part.length > 0);
    if (normalized.length === 0) {
      return;
    }

    discoveredText = `${discoveredText}\n${normalized.join("\n")}`;
    if (discoveredText.length > maxDiscoveredText) {
      discoveredText = discoveredText.slice(-maxDiscoveredText);
    }
  };

  const followsDiscoveredEntity = (query: string): boolean => {
    if (discoveredText.length === 0) {
      return false;
    }

    const characters = [...normalize(query)];
    for (let length = 3; length <= 6; length += 1) {
      for (
        let index = 0;
        index + length <= characters.length;
        index += 1
      ) {
        const term = characters.slice(index, index + length).join("");
        if (isHanTerm(term) && discoveredText.includes(term)) {
          return true;
        }
      }
    }
    return false;
  };

  return {
    beforeCall: (call) => {
      if (call.name !== "web-search") {
        return { allow: true };
      }

      if (executedSearchCalls >= searchAllowance) {
        const message =
          executedSearchCalls >= maxSearchCalls
            ? `本轮搜索已达到 ${executedSearchCalls} 次，停止继续检索。`
            : `本轮搜索已达到 ${executedSearchCalls} 次且没有新进展，停止继续检索。`;
        return {
          allow: false,
          stop: true,
          errorType: "search_budget_exhausted",
          message,
        };
      }

      const query = searchQuery(call);
      const normalizedQuery = normalize(query);

      if (
        anchors.length > 0 &&
        !anchors.some((anchor) => normalizedQuery.includes(anchor)) &&
        !followsDiscoveredEntity(query)
      ) {
        blockedCalls += 1;
        return {
          allow: false,
          stop: blockedCalls >= maxBlockedCalls,
          errorType: "query_drift",
          message:
            `查询“${query}”偏离原始问题实体。` +
            `后续搜索应包含：${anchors.join("、")}。`,
        };
      }

      const duplicate = seenQueries.some((previous) => {
        if (normalize(previous) === normalizedQuery) {
          return true;
        }
        if (
          cutoffDate !== null &&
          queryEvidenceFacets(previous) !== queryEvidenceFacets(query)
        ) {
          return false;
        }
        return similarity(previous, query) >= similarityThreshold;
      });
      if (duplicate) {
        blockedCalls += 1;
        return {
          allow: false,
          stop: blockedCalls >= maxBlockedCalls,
          errorType: "duplicate_query",
          message: `查询“${query}”与之前搜索过于相似，请改用新的关键词。`,
        };
      }

      return { allow: true };
    },
    afterCall: (call, output) => {
      if (call.name === "web-fetch") {
        rememberDiscoveredText(call.name, output);
        const evidenceDecision = evidence.observe(call.name, output);
        if (evidenceDecision !== null) {
          return { stop: true, reason: evidenceDecision.reason };
        }
        const coverageDecision = coverage.observe(call.name, output);
        return coverageDecision === null
          ? {}
          : { stop: true, reason: coverageDecision.reason };
      }

      if (call.name !== "web-search") {
        return {};
      }

      const query = searchQuery(call);
      if (query.length > 0) {
        seenQueries.push(query);
        executedSearchCalls += 1;
      }

      rememberDiscoveredText(call.name, output);

      const newUrls = searchResultUrls(output).filter(
        (url) => !seenUrls.has(url),
      );
      if (newUrls.length === 0) {
        consecutiveNoProgress += 1;
      } else {
        consecutiveNoProgress = 0;
        newUrls.forEach((url) => seenUrls.add(url));
        searchAllowance = Math.min(
          maxSearchCalls,
          searchAllowance + progressSearchBonus,
        );
      }

      const evidenceDecision = evidence.observe(call.name, output, query);
      if (evidenceDecision !== null) {
        return { stop: true, reason: evidenceDecision.reason };
      }

      const coverageDecision = coverage.observe(call.name, output);
      if (coverageDecision !== null) {
        return { stop: true, reason: coverageDecision.reason };
      }

      if (consecutiveNoProgress >= maxConsecutiveNoProgress) {
        const coverageStatus = coverage.status();
        const partialCoverage =
          coverageStatus.covered.length > 0 &&
          coverageStatus.missing.length > 0;
        if (
          !partialCoverage ||
          executedSearchCalls >= searchAllowance
        ) {
          return {
            stop: true,
            reason:
              "连续搜索没有发现新的结果 URL，停止重复检索并使用已有资料回答。",
          };
        }
      }
      if (seenUrls.size >= maxCandidateUrls) {
        return {
          stop: true,
          reason: `本轮候选来源数量达到安全上限 ${maxCandidateUrls}，停止继续检索。`,
        };
      }
      return {};
    },
  };
}

export { extractAnchors };
