import { describe, expect, it } from "vitest";

import { ChatSession } from "../../src/app/chat/index.js";
import type { LlmProvider } from "../../src/core/llm/index.js";

describe("ChatSession", () => {
  it("streams a response and stores the completed turn", async () => {
    const provider: LlmProvider = {
      complete: async () => {
        throw new Error("complete should not be called");
      },
      stream: async function* () {
        yield { type: "start", model: "test-model" } as const;
        yield { type: "text-delta", delta: "你" } as const;
        yield { type: "text-delta", delta: "好" } as const;
        yield { type: "done", finishReason: "stop" } as const;
      },
    };
    const session = new ChatSession({
      provider,
      providerLabel: "Test",
      model: "test-model",
      systemPrompt: "简洁回答",
      temperature: 0.4,
    });
    const chunks: string[] = [];

    for await (const event of session.send("打个招呼")) {
      if (event.type === "text-delta") {
        chunks.push(event.delta);
      }
    }

    expect(chunks.join("")).toBe("你好");
    expect(session.messages).toEqual([
      { role: "user", content: "打个招呼" },
      { role: "assistant", content: "你好" },
    ]);
  });

  it("falls back to non-streaming providers", async () => {
    const provider: LlmProvider = {
      complete: async () => ({
        model: "test-model",
        content: "完整回答",
        finishReason: "stop",
      }),
    };
    const session = new ChatSession({
      provider,
      providerLabel: "Test",
      model: "test-model",
      systemPrompt: "简洁回答",
      temperature: 0,
    });
    const chunks: string[] = [];

    for await (const event of session.send("问题")) {
      if (event.type === "text-delta") {
        chunks.push(event.delta);
      }
    }

    expect(chunks.join("")).toBe("完整回答");
  });
});
