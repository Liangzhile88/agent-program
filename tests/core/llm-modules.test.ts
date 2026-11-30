import { describe, expect, it } from "vitest";

import {
  asLlmProviderId,
  AssistantStreamAccumulator,
  assembleLlmRequest,
  createLlmAttribution,
  formatLlmAttribution,
  LlmConfigurationError,
  LlmProviderError,
  toAdapterFailure,
} from "../../src/core/llm/index.js";

describe("assembleLlmRequest", () => {
  it("combines system prompt, history and current input", () => {
    const request = assembleLlmRequest({
      model: "model-a",
      systemPrompt: "简洁回答",
      history: [
        { role: "user", content: "上一个问题" },
        { role: "assistant", content: "上一个回答" },
      ],
      input: "当前问题",
      temperature: 0.2,
    });

    expect(request.messages).toEqual([
      { role: "system", content: "简洁回答" },
      { role: "user", content: "上一个问题" },
      { role: "assistant", content: "上一个回答" },
      { role: "user", content: "当前问题" },
    ]);
    expect(request.temperature).toBe(0.2);
  });
});

describe("assistant stream", () => {
  it("accumulates deltas into a result", () => {
    const accumulator = new AssistantStreamAccumulator("fallback");
    accumulator.push({ type: "start", model: "model-a" });
    accumulator.push({ type: "text-delta", delta: "你" });
    accumulator.push({ type: "text-delta", delta: "好" });
    accumulator.push({ type: "done", finishReason: "stop" });

    expect(accumulator.result()).toEqual({
      model: "model-a",
      content: "你好",
      finishReason: "stop",
    });
    expect(accumulator.done).toBe(true);
  });
});

describe("LLM branded identifiers", () => {
  it("normalizes and formats provider attribution", () => {
    const attribution = createLlmAttribution(" deepseek ", " deepseek-flash ");

    expect(formatLlmAttribution(attribution)).toBe(
      "deepseek/deepseek-flash",
    );
  });

  it("rejects empty provider ids", () => {
    expect(() => asLlmProviderId(" ")).toThrow(LlmConfigurationError);
  });
});

describe("adapter failure", () => {
  it("maps timeouts to retryable provider errors", () => {
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    const failure = toAdapterFailure(timeout, {
      label: "Test Provider",
      stage: "request",
    });

    expect(failure).toBeInstanceOf(LlmProviderError);
    expect(failure.retryable).toBe(true);
    expect(failure.message).toContain("请求超时");
  });
});
