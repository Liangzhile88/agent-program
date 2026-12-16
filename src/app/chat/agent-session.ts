import {
  AgentLoopBudgetError,
  runAgentLoop,
} from "../../core/agent-loop/index.js";
import type {
  AgentLoopEvent,
  AgentLoopResult,
} from "../../core/agent-loop/index.js";
import type { AgentDefinition } from "../../core/agent/types.js";
import type { AgentTool } from "../../core/tools/index.js";
import {
  buildAttachmentStrategyPrompt,
  buildCountStrategyPrompt,
  buildCutoffDateStrategyPrompt,
  buildOriginStrategyPrompt,
  buildQuestionStrategyPrompt,
  buildRuntimeDatePrompt,
  classifyQuestion,
  extractCutoffDate,
  isCountQuestion,
} from "../../core/runtime/index.js";
import type {
  LlmMessage,
  LlmProvider,
} from "../../core/llm/types.js";
import { compactToolOutputForModel } from "../tool-output.js";
import { selectFinalizationEvidence } from "../finalization-evidence.js";
import { researchBudgetFor } from "../research-budget.js";
import { buildEvidenceCoverageStrategyPrompt } from "../evidence-coverage.js";
import { createResearchGuard, extractAnchors } from "../research-guard.js";

export interface AgentChatSessionOptions {
  readonly provider: LlmProvider;
  readonly providerLabel: string;
  readonly model: string;
  readonly systemPrompt: string;
  readonly tools: readonly AgentTool[];
  readonly history?: readonly LlmMessage[];
  readonly maxSteps?: number;
  readonly maxToolCalls?: number;
  readonly maxTokens?: number;
  readonly finalizationReserveTokens?: number;
  readonly maxSources?: number;
  readonly maxCandidateUrls?: number;
  readonly maxSearchCalls?: number;
  readonly maxBlockedCalls?: number;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly now?: () => Date | null;
}

export class AgentChatSession {
  #provider: LlmProvider;
  #providerLabel: string;
  #model: string;
  #systemPrompt: string;
  #messages: LlmMessage[];
  readonly #tools: readonly AgentTool[];
  readonly #maxSteps: number | undefined;
  readonly #maxToolCalls: number | undefined;
  readonly #maxTokens: number | undefined;
  readonly #finalizationReserveTokens: number | undefined;
  readonly #maxSources: number | undefined;
  readonly #maxCandidateUrls: number | undefined;
  readonly #maxSearchCalls: number | undefined;
  readonly #maxBlockedCalls: number | undefined;
  readonly #temperature: number | undefined;
  readonly #maxOutputTokens: number | undefined;
  readonly #now: () => Date | null;

  constructor(options: AgentChatSessionOptions) {
    this.#provider = options.provider;
    this.#providerLabel = options.providerLabel;
    this.#model = options.model;
    this.#systemPrompt = options.systemPrompt;
    this.#messages = [...(options.history ?? [])];
    this.#tools = options.tools;
    this.#maxSteps = options.maxSteps;
    this.#maxToolCalls = options.maxToolCalls;
    this.#maxTokens = options.maxTokens;
    this.#finalizationReserveTokens = options.finalizationReserveTokens;
    this.#maxSources = options.maxSources;
    this.#maxCandidateUrls = options.maxCandidateUrls;
    this.#maxSearchCalls = options.maxSearchCalls;
    this.#maxBlockedCalls = options.maxBlockedCalls;
    this.#temperature = options.temperature;
    this.#maxOutputTokens = options.maxOutputTokens;
    this.#now = options.now ?? (() => new Date());
  }

  get messages(): readonly LlmMessage[] {
    return this.#messages;
  }

  get providerLabel(): string {
    return this.#providerLabel;
  }

  get model(): string {
    return this.#model;
  }

  get systemPrompt(): string {
    return this.#systemPrompt;
  }

  setRuntime(
    provider: LlmProvider,
    providerLabel: string,
    model: string,
  ): void {
    this.#provider = provider;
    this.#providerLabel = providerLabel;
    this.#model = model;
  }

  setSystemPrompt(systemPrompt: string): void {
    this.#systemPrompt = systemPrompt;
  }

  clear(): void {
    this.#messages = [];
  }

  async send(
    input: string,
    options: {
      readonly signal?: AbortSignal;
      readonly onEvent?: (event: AgentLoopEvent) => void;
      readonly images?: readonly string[];
    } = {},
  ): Promise<string> {
    const questionProfile = classifyQuestion(input);
    const countQuestion = isCountQuestion(input);
    const hasCutoffDate = extractCutoffDate(input) !== null;
    const budget = researchBudgetFor(questionProfile.kind, {
      countQuestion,
      datedQuestion: hasCutoffDate,
    });
    const toolGuard = createResearchGuard(input, {
      initialSearchCalls: budget.initialSearchCalls,
      maxSearchCalls: this.#maxSearchCalls ?? budget.maxSearchCalls,
      progressSearchBonus: budget.progressSearchBonus,
      maxBlockedCalls: this.#maxBlockedCalls ?? budget.maxBlockedCalls,
      maxConsecutiveNoProgress: budget.maxConsecutiveNoProgress,
      maxCandidateUrls:
        this.#maxCandidateUrls ?? budget.maxCandidateUrls,
    });
    const anchors = extractAnchors(input);
    const agent: AgentDefinition = {
      id: "dsh",
      model: this.#model,
      systemPrompt: [
        this.#systemPrompt,
        buildRuntimeDatePrompt(this.#now()),
        buildQuestionStrategyPrompt(questionProfile),
        questionProfile.kind === "research" ||
        questionProfile.kind === "meme"
          ? buildOriginStrategyPrompt(input)
          : "",
        buildCountStrategyPrompt(input),
        countQuestion ? "" : buildCutoffDateStrategyPrompt(input),
        buildEvidenceCoverageStrategyPrompt(input, { anchors }),
        buildAttachmentStrategyPrompt(input),
      ]
        .filter((part) => part.length > 0)
        .join("\n\n"),
      tools: this.#tools,
    };
    let result: AgentLoopResult;

    try {
      result = await runAgentLoop({
        agent,
        provider: this.#provider,
        input,
        ...(options.images === undefined || options.images.length === 0
          ? {}
          : { inputImages: options.images }),
        history: this.#messages,
        ...(this.#maxSteps === undefined ? {} : { maxSteps: this.#maxSteps }),
        ...(this.#maxToolCalls === undefined
          ? {}
          : { maxToolCalls: this.#maxToolCalls }),
        ...(this.#maxTokens === undefined
          ? {}
          : { maxTokens: this.#maxTokens }),
        ...(this.#finalizationReserveTokens === undefined
          ? {}
          : {
              finalizationReserveTokens:
                this.#finalizationReserveTokens,
            }),
        toolGuard,
        serializeToolOutput: compactToolOutputForModel,
        finalizationEvidence: (messages) =>
          selectFinalizationEvidence(messages, {
            ...(this.#maxSources === undefined
              ? {}
              : { maxSources: this.#maxSources }),
          }),
        ...(this.#temperature === undefined
          ? {}
          : { temperature: this.#temperature }),
        ...(this.#maxOutputTokens === undefined
          ? {}
          : { maxOutputTokens: this.#maxOutputTokens }),
        ...(options.signal === undefined ? {} : { signal: options.signal }),
        ...(options.onEvent === undefined
          ? {}
          : { onEvent: options.onEvent }),
      });
    } catch (error) {
      if (error instanceof AgentLoopBudgetError) {
        this.#messages = [...error.messages.slice(1)];
      }
      throw error;
    }

    this.#messages = result.messages.slice(1);
    return result.output;
  }
}
