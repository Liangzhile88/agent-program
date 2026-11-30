import { describe, expect, it } from "vitest";

import { runAgentLoop } from "../../src/core/agent-loop/index.js";
import type { AgentDefinition } from "../../src/core/agent/index.js";
import type { LlmProvider } from "../../src/core/llm/index.js";

describe("runAgentLoop", () => {
  it("executes a requested tool and returns the final answer", async () => {
    let calls = 0;
    const provider: LlmProvider = {
      complete: async (request) => {
        calls += 1;

        if (calls === 1) {
          return {
            model: "example-model",
            content: "",
            finishReason: "tool_calls",
            toolCalls: [
              {
                id: "call-1",
                name: "search-source",
                arguments: { query: "事件来源" },
              },
            ],
          };
        }

        expect(
          request.messages.some((message) => message.role === "tool"),
        ).toBe(true);

        return {
          model: "example-model",
          content: "已根据公开来源整理事件。",
          finishReason: "stop",
        };
      },
    };
    const agent: AgentDefinition = {
      id: "research-assistant",
      model: "example-model",
      systemPrompt: "只根据工具结果回答。",
      tools: [
        {
          name: "search-source",
          description: "搜索公开来源",
          category: "search",
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" } },
          },
          execute: async ({ query }) => ({ query, results: [] }),
        },
      ],
    };

    const result = await runAgentLoop({
      agent,
      provider,
      input: "整理事件来源",
    });

    expect(result.output).toBe("已根据公开来源整理事件。");
    expect(result.steps).toBe(2);
    expect(result.messages.some((message) => message.role === "tool")).toBe(true);
  });
});
