import { describe, expect, it } from "vitest";

import { AgentChatSession } from "../../src/app/chat/index.js";
import type { AgentLoopEvent } from "../../src/core/agent-loop/index.js";
import type { AgentTool } from "../../src/core/tools/index.js";
import type { LlmProvider } from "../../src/core/llm/index.js";

describe("AgentChatSession", () => {
  it("executes web-search and preserves tool history", async () => {
    let calls = 0;
    const provider: LlmProvider = {
      complete: async () => {
        calls += 1;

        if (calls === 1) {
          return {
            model: "deepseek-flash",
            content: "",
            finishReason: "tool_calls",
            toolCalls: [
              {
                id: "call-1",
                name: "web-search",
                arguments: { query: "实时天气" },
              },
            ],
          };
        }

        return {
          model: "deepseek-flash",
          content: "根据来源，天气信息如下。",
          finishReason: "stop",
        };
      },
    };
    const tool: AgentTool = {
      name: "web-search",
      description: "搜索公开网页",
      category: "search",
      inputSchema: {
        type: "object",
        properties: { query: { type: "string" } },
      },
      execute: async ({ query }) => ({
        providerId: "deepseek",
        query,
        results: [],
        filteredCount: 0,
      }),
    };
    const session = new AgentChatSession({
      provider,
      providerLabel: "DeepSeek",
      model: "deepseek-flash",
      systemPrompt: "实时信息必须搜索",
      tools: [tool],
    });
    const events: AgentLoopEvent[] = [];
    const output = await session.send("查询实时天气", {
      onEvent: (event) => events.push(event),
    });

    expect(output).toBe("根据来源，天气信息如下。");
    expect(events.some((event) => event.type === "tool-start")).toBe(true);
    expect(events.some((event) => event.type === "tool-end")).toBe(true);
    expect(session.messages).toHaveLength(4);
    expect(session.messages.some((message) => message.role === "tool")).toBe(
      true,
    );
  });
});
