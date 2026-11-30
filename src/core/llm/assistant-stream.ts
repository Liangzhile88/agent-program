import { appendTextContent } from "./content.js";
import type {
  LlmResult,
  LlmStreamEvent,
} from "./types.js";

export class AssistantStreamAccumulator {
  #model: string;
  #content = "";
  #finishReason: string | null = null;
  #done = false;

  constructor(model: string) {
    this.#model = model;
  }

  push(event: LlmStreamEvent): void {
    switch (event.type) {
      case "start":
        this.#model = event.model;
        break;
      case "text-delta":
        this.#content = appendTextContent(this.#content, event.delta);
        break;
      case "done":
        this.#finishReason = event.finishReason;
        this.#done = true;
        break;
    }
  }

  get content(): string {
    return this.#content;
  }

  get done(): boolean {
    return this.#done;
  }

  result(): LlmResult {
    return {
      model: this.#model,
      content: this.#content,
      finishReason: this.#finishReason,
    };
  }
}

export async function collectAssistantStream(
  events: AsyncIterable<LlmStreamEvent>,
  fallbackModel = "unknown",
): Promise<LlmResult> {
  const accumulator = new AssistantStreamAccumulator(fallbackModel);

  for await (const event of events) {
    accumulator.push(event);
  }

  return accumulator.result();
}
