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

  it("injects the current runtime date into every request", async () => {
    const systemPrompts: string[] = [];
    let current = new Date(2026, 11, 16, 12, 0);
    const provider: LlmProvider = {
      complete: async (request) => {
        systemPrompts.push(request.messages[0]?.content ?? "");
        return {
          model: "test-model",
          content: "答",
          finishReason: "stop",
        };
      },
    };
    const session = new ChatSession({
      provider,
      providerLabel: "Test",
      model: "test-model",
      systemPrompt: "简洁回答",
      temperature: 0,
      now: () => current,
    });

    for await (const event of session.send("第一问")) {
      void event;
    }
    current = new Date(2026, 11, 17, 12, 0);
    for await (const event of session.send("第二问")) {
      void event;
    }

    expect(systemPrompts[0]).toContain("当前日期是 2026-12-16");
    expect(systemPrompts[1]).toContain("当前日期是 2026-12-17");
    expect(systemPrompts[1]).not.toContain("2026-12-16");
  });
});
