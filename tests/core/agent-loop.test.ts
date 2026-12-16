import { describe, expect, it } from "vitest";

import {
  AgentLoopBudgetError,
  runAgentLoop,
} from "../../src/core/agent-loop/index.js";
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

  it("returns tool failures to the model so it can recover", async () => {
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
                arguments: { query: "test" },
              },
            ],
          };
        }

        const toolMessage = request.messages.find(
          (message) => message.role === "tool",
        );
        expect(toolMessage?.content).toContain("tool_execution_failed");
        return {
          model: "example-model",
          content: "工具失败后已换用可用信息回答。",
          finishReason: "stop",
        };
      },
    };
    const agent: AgentDefinition = {
      id: "recovering-agent",
      model: "example-model",
      systemPrompt: "失败后继续完成任务。",
      tools: [
        {
          name: "search-source",
          description: "搜索公开来源",
          category: "search",
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
          execute: async () => {
            throw new Error("provider unavailable");
          },
        },
      ],
    };

    const result = await runAgentLoop({
      agent,
      provider,
      input: "回答问题",
    });

    expect(result.output).toContain("换用可用信息");
    expect(result.toolCalls).toBe(1);
  });

  it("validates tool arguments before execution", async () => {
    let calls = 0;
    let executed = false;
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
                arguments: { query: 42 },
              },
            ],
          };
        }

        expect(
          request.messages.find((message) => message.role === "tool")?.content,
        ).toContain("invalid_arguments");
        return {
          model: "example-model",
          content: "参数修正失败后给出降级答案。",
          finishReason: "stop",
        };
      },
    };

    const result = await runAgentLoop({
      agent: {
        id: "validation-agent",
        model: "example-model",
        systemPrompt: "测试参数校验。",
        tools: [
          {
            name: "search-source",
            description: "搜索公开来源",
            category: "search",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" } },
              required: ["query"],
              additionalProperties: false,
            },
            execute: async () => {
              executed = true;
              return {};
            },
          },
        ],
      },
      provider,
      input: "回答问题",
    });

    expect(executed).toBe(false);
    expect(result.output).toContain("降级答案");
  });

  it("passes the abort signal to model requests", async () => {
    const controller = new AbortController();
    let receivedSignal: AbortSignal | undefined;
    const provider: LlmProvider = {
      complete: async (_request, signal) => {
        receivedSignal = signal;
        return {
          model: "example-model",
          content: "回答",
          finishReason: "stop",
        };
      },
    };

    await runAgentLoop({
      agent: {
        id: "cancel-agent",
        model: "example-model",
        systemPrompt: "测试取消。",
        tools: [],
      },
      provider,
      input: "回答问题",
      signal: controller.signal,
    });

    expect(receivedSignal).toBe(controller.signal);
  });

  it("enforces the tool-call budget", async () => {
    const provider: LlmProvider = {
      complete: async () => ({
        model: "example-model",
        content: "",
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: "call-1",
            name: "search-source",
            arguments: { query: "test" },
          },
        ],
      }),
    };

    await expect(
      runAgentLoop({
        agent: {
          id: "budget-agent",
          model: "example-model",
          systemPrompt: "测试预算。",
          tools: [
            {
              name: "search-source",
              description: "搜索公开来源",
              category: "search",
              inputSchema: {
                type: "object",
                properties: { query: { type: "string" } },
                required: ["query"],
              },
              execute: async () => ({ results: [] }),
            },
          ],
        },
        provider,
        input: "持续调用工具",
        maxSteps: 5,
        maxToolCalls: 1,
      }),
    ).rejects.toMatchObject<Partial<AgentLoopBudgetError>>({
      code: "max_tool_calls",
    });
  });

  it("returns a completed answer even when it exceeds the token budget", async () => {
    const provider: LlmProvider = {
      complete: async () => ({
        model: "example-model",
        content: "完整答案",
        finishReason: "stop",
        usage: {
          inputTokens: 100,
          outputTokens: 200,
          totalTokens: 300,
        },
      }),
    };

    const result = await runAgentLoop({
      agent: {
        id: "final-answer-agent",
        model: "example-model",
        systemPrompt: "测试预算。",
        tools: [],
      },
      provider,
      input: "回答问题",
      maxTokens: 250,
    });

    expect(result.output).toBe("完整答案");
  });

  it("finalizes from existing evidence when the research guard stops", async () => {
    let calls = 0;
    const events: string[] = [];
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
                name: "web-search",
                arguments: { query: "张铁牛 网络" },
              },
            ],
          };
        }

        expect(request.tools).toBeUndefined();
        return {
          model: "example-model",
          content: "根据已有搜索结果，张铁牛需要更多上下文才能确认。",
          finishReason: "stop",
        };
      },
    };

    const result = await runAgentLoop({
      agent: {
        id: "guard-agent",
        model: "example-model",
        systemPrompt: "测试收尾。",
        tools: [
          {
            name: "web-search",
            description: "搜索",
            category: "search",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" } },
              required: ["query"],
            },
            execute: async () => ({
              providerId: "deepseek",
              query: "张铁牛 网络",
              results: [],
            }),
          },
        ],
      },
      provider,
      input: "张铁牛在网络上指的是谁？",
      maxTokens: 10_000,
      finalizationReserveTokens: 2_000,
      toolGuard: {
        beforeCall: () => ({ allow: true }),
        afterCall: () => ({
          stop: true,
          reason: "连续搜索没有新结果。",
        }),
      },
      onEvent: (event) => events.push(event.type),
    });

    expect(result.output).toContain("根据已有搜索结果");
    expect(calls).toBe(2);
    expect(events).toContain("finalization-start");
  });

  it("finalizes through a clean prompt without tool protocol history", async () => {
    let calls = 0;
    let executions = 0;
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
                name: "web-search",
                arguments: { query: "张铁牛 梗" },
              },
              {
                id: "call-2",
                name: "web-search",
                arguments: { query: "张铁牛 出处" },
              },
            ],
          };
        }

        expect(request.messages.some((message) => message.role === "tool")).toBe(
          false,
        );
        expect(
          request.messages.some(
            (message) => (message.toolCalls?.length ?? 0) > 0,
          ),
        ).toBe(false);
        const prompt = request.messages.at(-1)?.content ?? "";
        expect(prompt).toContain("已有工具证据");
        expect(prompt).toContain("最可能的答案");
        expect(prompt).toContain("标注不确定");
        expect(prompt).toContain("禁止输出空内容");
        expect(prompt).toContain("优先采用历史页面/截止日期对应值");
        return {
          model: "example-model",
          content: "已根据当前结果收尾。",
          finishReason: "stop",
        };
      },
    };

    const result = await runAgentLoop({
      agent: {
        id: "multi-tool-agent",
        model: "example-model",
        systemPrompt: "测试工具历史。",
        tools: [
          {
            name: "web-search",
            description: "搜索",
            category: "search",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" } },
              required: ["query"],
            },
            execute: async () => {
              executions += 1;
              return { results: [] };
            },
          },
        ],
      },
      provider,
      input: "张铁牛在网络上指的是谁？",
      maxTokens: 10_000,
      finalizationReserveTokens: 2_000,
      toolGuard: {
        beforeCall: () => ({ allow: true }),
        afterCall: () => ({
          stop: true,
          reason: "来源已经足够，停止继续搜索。",
        }),
      },
    });

    expect(executions).toBe(1);
    expect(result.output).toContain("收尾");
    expect(result.messages.some((message) => message.role === "tool")).toBe(
      true,
    );
  });

  it("retries finalization once when the first finalization output is empty", async () => {
    let calls = 0;
    const finalizationPrompts: string[] = [];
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
                name: "web-search",
                arguments: { query: "测试" },
              },
            ],
          };
        }

        finalizationPrompts.push(request.messages.at(-1)?.content ?? "");
        if (calls === 2) {
          return {
            model: "example-model",
            content: " \n ",
            finishReason: "stop",
            usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 },
          };
        }

        return {
          model: "example-model",
          content: "最可能答案：42（证据有限，存在不确定性）",
          finishReason: "stop",
          usage: { inputTokens: 5, outputTokens: 10, totalTokens: 15 },
        };
      },
    };

    const result = await runAgentLoop({
      agent: {
        id: "retry-finalization-agent",
        model: "example-model",
        systemPrompt: "测试收尾重试。",
        tools: [
          {
            name: "web-search",
            description: "搜索",
            category: "search",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" } },
              required: ["query"],
            },
            execute: async () => ({ results: [] }),
          },
        ],
      },
      provider,
      input: "回答问题",
      maxTokens: 10_000,
      finalizationReserveTokens: 2_000,
      toolGuard: {
        beforeCall: () => ({ allow: true }),
        afterCall: () => ({
          stop: true,
          reason: "证据已足够。",
        }),
      },
    });

    expect(calls).toBe(3);
    expect(finalizationPrompts).toHaveLength(2);
    expect(finalizationPrompts[0]).not.toContain("上一次收尾请求");
    expect(finalizationPrompts[1]).toContain(
      "上一次收尾请求返回了空内容",
    );
    expect(result.output).toBe("最可能答案：42（证据有限，存在不确定性）");
    expect(result.usage).toEqual({
      inputTokens: 10,
      outputTokens: 15,
      totalTokens: 25,
    });
  });

  it("extracts existing assistant content when finalization stays empty", async () => {
    let calls = 0;
    const provider: LlmProvider = {
      complete: async () => {
        calls += 1;
        if (calls === 1) {
          return {
            model: "example-model",
            content: "草稿答案：12345",
            finishReason: "tool_calls",
            toolCalls: [
              {
                id: "call-1",
                name: "web-search",
                arguments: { query: "测试" },
              },
            ],
          };
        }

        return {
          model: "example-model",
          content: "",
          finishReason: "stop",
        };
      },
    };

    const result = await runAgentLoop({
      agent: {
        id: "assistant-fallback-agent",
        model: "example-model",
        systemPrompt: "测试助手内容兜底。",
        tools: [
          {
            name: "web-search",
            description: "搜索",
            category: "search",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" } },
              required: ["query"],
            },
            execute: async () => ({ results: [] }),
          },
        ],
      },
      provider,
      input: "回答问题",
      maxTokens: 10_000,
      finalizationReserveTokens: 2_000,
      toolGuard: {
        beforeCall: () => ({ allow: true }),
        afterCall: () => ({
          stop: true,
          reason: "证据已足够。",
        }),
      },
    });

    expect(calls).toBe(3);
    expect(result.output).toBe("草稿答案：12345");
  });

  it("falls back to evidence excerpt instead of a refusal when finalization stays empty", async () => {
    let calls = 0;
    const provider: LlmProvider = {
      complete: async () => {
        calls += 1;
        if (calls === 1) {
          return {
            model: "example-model",
            content: "",
            finishReason: "tool_calls",
            toolCalls: [
              {
                id: "call-1",
                name: "web-search",
                arguments: { query: "测试" },
              },
            ],
          };
        }

        return {
          model: "example-model",
          content: "",
          finishReason: "stop",
        };
      },
    };

    const result = await runAgentLoop({
      agent: {
        id: "evidence-fallback-agent",
        model: "example-model",
        systemPrompt: "测试证据兜底。",
        tools: [
          {
            name: "web-search",
            description: "搜索",
            category: "search",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" } },
              required: ["query"],
            },
            execute: async () => ({ answer_count: 12345 }),
          },
        ],
      },
      provider,
      input: "回答问题",
      maxTokens: 10_000,
      finalizationReserveTokens: 2_000,
      toolGuard: {
        beforeCall: () => ({ allow: true }),
        afterCall: () => ({
          stop: true,
          reason: "证据已足够。",
        }),
      },
    });

    expect(calls).toBe(3);
    expect(result.output).toContain("最可能答案");
    expect(result.output).toContain("12345");
    expect(result.output).not.toContain("资料不足");
    expect(result.output).not.toContain("当前资料不足以生成可靠回答");
  });

  it("checks cutoff-aligned evidence in the finalization prompt", async () => {
    let calls = 0;
    let finalPrompt = "";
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
                name: "web-search",
                arguments: { query: "某公司 CEO 2025年3月1日" },
              },
            ],
          };
        }
        finalPrompt = request.messages.at(-1)?.content ?? "";
        return {
          model: "example-model",
          content: "已根据历史证据收尾。",
          finishReason: "stop",
        };
      },
    };

    const result = await runAgentLoop({
      agent: {
        id: "dated-finalization-agent",
        model: "example-model",
        systemPrompt: "测试截止日期收尾。",
        tools: [
          {
            name: "web-search",
            description: "搜索",
            category: "search",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" } },
              required: ["query"],
            },
            execute: async () => ({ results: [] }),
          },
        ],
      },
      provider,
      input: "截至 2025年3月1日，某公司CEO是谁？",
      toolGuard: {
        beforeCall: () => ({ allow: true }),
        afterCall: () => ({
          stop: true,
          reason: "证据已足够。",
        }),
      },
    });

    expect(result.output).toContain("收尾");
    expect(finalPrompt).toContain("本题带明确截止日期（2025-03-01）");
    expect(finalPrompt).toContain("当前值");
    expect(finalPrompt).toContain("不得写成截止日的精确值");
  });
});
