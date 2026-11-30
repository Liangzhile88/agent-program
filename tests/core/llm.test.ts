import { describe, expect, it } from "vitest";

import {
  LlmConfigurationError,
  loadLlmCallConfig,
  retryDelayMs,
  systemMessage,
  userMessage,
} from "../../src/core/llm/index.js";

describe("loadLlmCallConfig", () => {
  it("builds a normalized provider-neutral configuration", () => {
    const config = loadLlmCallConfig({
      apiKey: "test-key",
      baseUrl: "https://llm.example.com/v1/",
      model: "example-model",
      timeoutMs: 12_000,
    });

    expect(config).toEqual({
      apiKey: "test-key",
      baseUrl: "https://llm.example.com/v1",
      model: "example-model",
      timeoutMs: 12_000,
    });
  });

  it("requires a base URL and model", () => {
    expect(() =>
      loadLlmCallConfig({
        apiKey: "test-key",
        model: "example-model",
      }),
    ).toThrow(LlmConfigurationError);
  });
});

describe("LLM messages", () => {
  it("normalizes message content", () => {
    expect(systemMessage("  Be concise.  ")).toEqual({
      role: "system",
      content: "Be concise.",
    });
    expect(userMessage("Summarize the research material.")).toEqual({
      role: "user",
      content: "Summarize the research material.",
    });
  });

  it("rejects empty message content", () => {
    expect(() => userMessage("   ")).toThrow("LLM 消息内容不能为空");
  });
});

describe("retry policy", () => {
  it("uses capped exponential backoff", () => {
    expect(
      retryDelayMs(
        { maxAttempts: 4, baseDelayMs: 500, maxDelayMs: 1_500 },
        3,
      ),
    ).toBe(1_500);
  });
});
