import type {
  AgentLoopEvent,
  AgentLoopResult,
} from "../../core/agent-loop/index.js";
import { runAgentLoop } from "../../core/agent-loop/index.js";
import type { AgentDefinition } from "../../core/agent/types.js";
import type { AgentTool } from "../../core/tools/index.js";
import type {
  LlmMessage,
  LlmProvider,
} from "../../core/llm/types.js";

export interface AgentChatSessionOptions {
  readonly provider: LlmProvider;
  readonly providerLabel: string;
  readonly model: string;
  readonly systemPrompt: string;
  readonly tools: readonly AgentTool[];
  readonly history?: readonly LlmMessage[];
  readonly maxSteps?: number;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
}

export class AgentChatSession {
  #provider: LlmProvider;
  #providerLabel: string;
  #model: string;
  #systemPrompt: string;
  #messages: LlmMessage[];
  readonly #tools: readonly AgentTool[];
  readonly #maxSteps: number | undefined;
  readonly #temperature: number | undefined;
  readonly #maxOutputTokens: number | undefined;

  constructor(options: AgentChatSessionOptions) {
    this.#provider = options.provider;
    this.#providerLabel = options.providerLabel;
    this.#model = options.model;
    this.#systemPrompt = options.systemPrompt;
    this.#messages = [...(options.history ?? [])];
    this.#tools = options.tools;
    this.#maxSteps = options.maxSteps;
    this.#temperature = options.temperature;
    this.#maxOutputTokens = options.maxOutputTokens;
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
    } = {},
  ): Promise<string> {
    const agent: AgentDefinition = {
      id: "dsh",
      model: this.#model,
      systemPrompt: this.#systemPrompt,
      tools: this.#tools,
    };
    const result: AgentLoopResult = await runAgentLoop({
      agent,
      provider: this.#provider,
      input,
      history: this.#messages,
      ...(this.#maxSteps === undefined ? {} : { maxSteps: this.#maxSteps }),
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

    this.#messages = result.messages.slice(1);
    return result.output;
  }
}
