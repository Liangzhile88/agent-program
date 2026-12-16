import { assembleLlmRequest } from "../../core/llm/assembler.js";
import { AssistantStreamAccumulator } from "../../core/llm/assistant-stream.js";
import { buildRuntimeDatePrompt } from "../../core/runtime/index.js";
import type {
  LlmMessage,
  LlmProvider,
  LlmStreamEvent,
} from "../../core/llm/types.js";

export interface ChatSessionOptions {
  readonly provider: LlmProvider;
  readonly providerLabel: string;
  readonly model: string;
  readonly systemPrompt: string;
  readonly temperature: number;
  readonly maxOutputTokens?: number;
  readonly history?: readonly LlmMessage[];
  readonly now?: () => Date | null;
}

export class ChatSession {
  #provider: LlmProvider;
  #providerLabel: string;
  #model: string;
  #systemPrompt: string;
  readonly #temperature: number;
  readonly #maxOutputTokens: number | undefined;
  readonly #now: () => Date | null;
  #messages: LlmMessage[];

  constructor(options: ChatSessionOptions) {
    this.#provider = options.provider;
    this.#providerLabel = options.providerLabel;
    this.#model = options.model;
    this.#systemPrompt = options.systemPrompt;
    this.#temperature = options.temperature;
    this.#maxOutputTokens = options.maxOutputTokens;
    this.#messages = [...(options.history ?? [])];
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

  async *send(
    input: string,
    signal?: AbortSignal,
  ): AsyncIterable<LlmStreamEvent> {
    const request = assembleLlmRequest({
      model: this.#model,
      systemPrompt: [
        this.#systemPrompt,
        buildRuntimeDatePrompt(this.#now()),
      ]
        .filter((part) => part.length > 0)
        .join("\n\n"),
      history: this.#messages,
      input,
      temperature: this.#temperature,
      ...(this.#maxOutputTokens === undefined
        ? {}
        : { maxOutputTokens: this.#maxOutputTokens }),
    });
    const currentUser = request.messages.at(-1);
    const accumulator = new AssistantStreamAccumulator(this.#model);

    if (this.#provider.stream !== undefined) {
      for await (const event of this.#provider.stream(request, signal)) {
        accumulator.push(event);
        yield event;
      }
    } else {
      const result = await this.#provider.complete(request, signal);
      yield { type: "start", model: result.model };

      if (result.content.length > 0) {
        yield { type: "text-delta", delta: result.content };
      }

      yield { type: "done", finishReason: result.finishReason };
      accumulator.push({ type: "start", model: result.model });
      accumulator.push({ type: "text-delta", delta: result.content });
      accumulator.push({ type: "done", finishReason: result.finishReason });
    }

    if (currentUser === undefined) {
      throw new Error("LLM 请求缺少当前用户消息。");
    }

    this.#messages = [
      ...this.#messages,
      currentUser,
      { role: "assistant", content: accumulator.content },
    ];
  }
}
