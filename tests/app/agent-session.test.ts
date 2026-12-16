import { describe, expect, it } from "vitest";

import { AgentChatSession } from "../../src/app/chat/index.js";
import {
  AgentLoopBudgetError,
  type AgentLoopEvent,
} from "../../src/core/agent-loop/index.js";
import type { AgentTool } from "../../src/core/tools/index.js";
import type { LlmProvider } from "../../src/core/llm/index.js";

describe("AgentChatSession", () => {
  it("executes web-search and preserves tool history", async () => {
    let calls = 0;
    const provider: LlmProvider = {
      complete: async (request) => {
        calls += 1;

        if (calls === 1) {
          expect(request.messages[0]?.content).toContain("时效信息");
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

  it("passes attachment OCR text back to the model", async () => {
    let calls = 0;
    const provider: LlmProvider = {
      complete: async (request) => {
        calls += 1;
        if (calls === 1) {
          expect(request.messages[0]?.content).toContain("web-assets");
          expect(request.messages[0]?.content).toContain("ocrText");
          return {
            model: "deepseek-flash",
            content: "",
            finishReason: "tool_calls",
            toolCalls: [
              {
                id: "call-assets",
                name: "web-assets",
                arguments: {
                  url: "https://example.com/assets/0?ticket=abc",
                },
              },
            ],
          };
        }

        const toolMessage = request.messages.find(
          (message) => message.role === "tool",
        );
        expect(toolMessage?.content).toContain(
          "OSIRIS-REx 样本返回舱",
        );
        return {
          model: "deepseek-flash",
          content: "样本返回舱于 2023 年 9 月 24 日着陆。",
          finishReason: "stop",
        };
      },
    };
    const session = new AgentChatSession({
      provider,
      providerLabel: "DeepSeek",
      model: "deepseek-flash",
      systemPrompt: "测试附件 OCR",
      tools: [
        {
          name: "web-assets",
          description: "验证图片并识别文字",
          category: "retrieval",
          inputSchema: {
            type: "object",
            properties: { url: { type: "string" } },
            required: ["url"],
          },
          execute: async () => ({
            ok: true,
            sourceUrl: "https://example.com/assets/0?ticket=abc",
            images: [
              {
                url: "https://example.com/assets/0?ticket=abc",
                sourceUrl: "https://example.com/assets/0?ticket=abc",
                alt: "",
                contentType: "image/png",
                bytes: 123,
                validation: "http",
                ocrText: "OSIRIS-REx 样本返回舱",
              },
            ],
            skipped: 0,
          }),
        },
      ],
    });

    const output = await session.send(
      "请根据附件回答：![附件 1](https://example.com/assets/0?ticket=abc)",
    );

    expect(output).toContain("2023");
    expect(calls).toBe(2);
  });

  it("keeps the turn history when the tool budget stops the loop", async () => {
    let calls = 0;
    const provider: LlmProvider = {
      complete: async () => {
        calls += 1;
        return {
          model: "deepseek-flash",
          content: "",
          finishReason: "tool_calls",
          toolCalls: [
            {
              id: `call-${calls}`,
              name: "web-search",
              arguments: { query: "实时天气" },
            },
          ],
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
        required: ["query"],
      },
      execute: async () => ({ results: [] }),
    };
    const session = new AgentChatSession({
      provider,
      providerLabel: "DeepSeek",
      model: "deepseek-flash",
      systemPrompt: "测试预算",
      tools: [tool],
      maxSteps: 5,
      maxToolCalls: 1,
    });

    await expect(session.send("查询实时天气")).rejects.toBeInstanceOf(
      AgentLoopBudgetError,
    );

    expect(session.messages.some((message) => message.role === "user")).toBe(
      true,
    );
    expect(session.messages.some((message) => message.role === "tool")).toBe(
      true,
    );
  });

  it("blocks unrelated search queries before execution", async () => {
    let calls = 0;
    let executed = false;
    const provider: LlmProvider = {
      complete: async (request) => {
        calls += 1;
        if (calls === 1) {
          return {
            model: "deepseek-flash",
            content: "",
            finishReason: "tool_calls",
            toolCalls: [
              {
                id: "call-drift",
                name: "web-search",
                arguments: { query: "John Ternus named Apple CEO" },
              },
            ],
          };
        }

        expect(
          request.messages.find((message) => message.role === "tool")?.content,
        ).toContain("query_drift");
        return {
          model: "deepseek-flash",
          content: "改用张铁牛相关关键词后仍无足够资料。",
          finishReason: "stop",
        };
      },
    };
    const session = new AgentChatSession({
      provider,
      providerLabel: "DeepSeek",
      model: "deepseek-flash",
      systemPrompt: "测试查询锚定",
      tools: [
        {
          name: "web-search",
          description: "搜索公开网页",
          category: "search",
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
          execute: async () => {
            executed = true;
            return { results: [] };
          },
        },
      ],
    });

    const output = await session.send("张铁牛在网络上指的是谁？");

    expect(output).toContain("张铁牛");
    expect(executed).toBe(false);
  });

  it("sends only compact search results back to the model", async () => {
    let calls = 0;
    const provider: LlmProvider = {
      complete: async (request) => {
        calls += 1;
        if (calls === 1) {
          return {
            model: "deepseek-flash",
            content: "",
            finishReason: "tool_calls",
            toolCalls: [
              {
                id: "call-search",
                name: "web-search",
                arguments: { query: "张铁牛 网络" },
              },
            ],
          };
        }

        const toolMessage = request.messages.find(
          (message) => message.role === "tool",
        );
        const payload = JSON.parse(toolMessage?.content ?? "{}") as {
          results?: unknown[];
        };
        expect(payload.results).toHaveLength(8);
        expect(toolMessage?.content).not.toContain("FULL_PAGE_MARKER");
        return {
          model: "deepseek-flash",
          content: "根据精简结果回答。",
          finishReason: "stop",
        };
      },
    };
    const longText = `FULL_PAGE_MARKER ${"长".repeat(2000)}`;
    const session = new AgentChatSession({
      provider,
      providerLabel: "DeepSeek",
      model: "deepseek-flash",
      systemPrompt: "测试搜索结果压缩",
      tools: [
        {
          name: "web-search",
          description: "搜索公开网页",
          category: "search",
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
          execute: async () => ({
            providerId: "deepseek",
            query: "张铁牛 网络",
            filteredCount: 0,
            results: Array.from({ length: 10 }, (_, index) => ({
              source: {
                id: `src_${index}`,
                url: `https://example.com/${index}`,
                title: `张铁牛 ${index}`,
                text: longText,
              },
              snippet: "张铁牛相关摘要",
              summary: longText,
              rankScore: 1,
              authority: null,
              hasContent: false,
            })),
          }),
        },
      ],
    });

    const output = await session.send("张铁牛在网络上指的是谁？");

    expect(output).toContain("精简结果");
  });

  it("uses a clean finalization request after exhausting the search budget", async () => {
    let calls = 0;
    let urlOffset = 0;
    const provider: LlmProvider = {
      complete: async (request) => {
        calls += 1;
        if (calls <= 3) {
          const queries = [
            "猫 meme 小跳蛙 视频",
            "猫 meme 小跳蛙 bilibili",
            "猫 meme 小跳蛙 链接",
          ];
          return {
            model: "deepseek-flash",
            content: "",
            finishReason: "tool_calls",
            toolCalls: [
              {
                id: `call-${calls}`,
                name: "web-search",
                arguments: {
                  query: queries[calls - 1] ?? "猫 meme 小跳蛙",
                },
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
        expect(prompt).toContain("工具证据");
        expect(prompt).toContain("本轮搜索已达到 2 次");
        expect(prompt).toContain("[来源 2]");
        expect(prompt).not.toContain("[来源 3]");
        return {
          model: "deepseek-flash",
          content: "已根据已有来源整理猫 meme 链接。",
          finishReason: "stop",
        };
      },
    };
    const session = new AgentChatSession({
      provider,
      providerLabel: "DeepSeek",
      model: "deepseek-flash",
      systemPrompt: "测试多轮搜索收尾",
      maxSearchCalls: 2,
      maxSources: 2,
      maxTokens: 10_000,
      finalizationReserveTokens: 2_000,
      tools: [
        {
          name: "web-search",
          description: "搜索公开网页",
          category: "search",
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
          execute: async () => {
            const results = Array.from({ length: 5 }, (_, index) => ({
              source: {
                id: `src_${urlOffset + index}`,
                url: `https://example.com/image-${urlOffset + index}`,
                title: "猫 meme 小跳蛙",
                text: "摘要",
              },
              snippet: "猫 meme 小跳蛙摘要",
              summary: "摘要",
              rankScore: 1,
              authority: null,
              hasContent: false,
            }));
            urlOffset += 5;
            return {
              providerId: "deepseek",
              query: "猫 meme 小跳蛙",
              filteredCount: 0,
              results,
            };
          },
        },
      ],
    });

    const output = await session.send("猫 meme 版《小跳蛙》链接");

    expect(output).toContain("猫 meme");
    expect(calls).toBe(4);
    expect(session.messages.some((message) => message.role === "tool")).toBe(
      true,
    );
  });

  it("treats maxSources as a finalization context limit instead of a search stop", async () => {
    let calls = 0;
    let urlOffset = 0;
    const provider: LlmProvider = {
      complete: async (request) => {
        calls += 1;
        if (calls <= 3) {
          const queries = [
            "猫猫虫 meme 视频合集",
            "猫猫虫 meme 素材 下载",
            "猫猫虫 表情包 出处",
          ];
          return {
            model: "deepseek-flash",
            content: "",
            finishReason: "tool_calls",
            toolCalls: [
              {
                id: `call-${calls}`,
                name: "web-search",
                arguments: {
                  query: queries[calls - 1] ?? "猫猫虫 meme",
                },
              },
            ],
          };
        }

        expect(
          request.messages.some((message) => message.role === "tool"),
        ).toBe(true);
        return {
          model: "deepseek-flash",
          content: "已根据 30 个候选来源完成筛选。",
          finishReason: "stop",
        };
      },
    };
    const events: AgentLoopEvent[] = [];
    const session = new AgentChatSession({
      provider,
      providerLabel: "DeepSeek",
      model: "deepseek-flash",
      systemPrompt: "测试软来源上限",
      maxSources: 20,
      tools: [
        {
          name: "web-search",
          description: "搜索公开网页",
          category: "search",
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
          execute: async () => {
            const results = Array.from({ length: 10 }, (_, index) => ({
              source: {
                id: `src_${urlOffset + index}`,
                url: `https://example.com/meme-${urlOffset + index}`,
                title: "猫猫虫 meme",
                text: "摘要",
              },
              snippet: "猫猫虫 meme 摘要",
              summary: "摘要",
              rankScore: 1,
              authority: null,
              hasContent: false,
            }));
            urlOffset += 10;
            return {
              providerId: "deepseek",
              query: "猫猫虫 meme",
              filteredCount: 0,
              results,
            };
          },
        },
      ],
    });

    const output = await session.send("“猫猫虫”meme 视频合集", {
      onEvent: (event) => events.push(event),
    });

    expect(output).toContain("30 个候选来源");
    expect(calls).toBe(4);
    expect(
      events.filter((event) => event.type === "finalization-start"),
    ).toHaveLength(0);
    expect(
      events.filter(
        (event) =>
          event.type === "tool-end" && event.call.name === "web-search",
      ),
    ).toHaveLength(3);
  });

  it("injects the runtime date on each send and marks it unknown when unavailable", async () => {
    const systemPrompts: string[] = [];
    let current: Date | null = new Date(2026, 11, 16, 12, 0);
    const provider: LlmProvider = {
      complete: async (request) => {
        systemPrompts.push(request.messages[0]?.content ?? "");
        return {
          model: "deepseek-flash",
          content: "直接回答",
          finishReason: "stop",
        };
      },
    };
    const session = new AgentChatSession({
      provider,
      providerLabel: "DeepSeek",
      model: "deepseek-flash",
      systemPrompt: "测试运行时日期",
      tools: [],
      now: () => current,
    });

    await session.send("解释一下 JavaScript 的 async 原理");
    current = new Date(2026, 11, 17, 12, 0);
    await session.send("解释一下闭包");
    current = null;
    await session.send("解释一下事件循环");

    expect(systemPrompts[0]).toContain("当前日期是 2026-12-16");
    expect(systemPrompts[1]).toContain("当前日期是 2026-12-17");
    expect(systemPrompts[1]).not.toContain("2026-12-16");
    expect(systemPrompts[2]).toContain("运行时当前日期不可用");
    expect(systemPrompts[2]).toContain("不得把实时");
  });

  it("adds cutoff date alignment rules for non-count dated questions", async () => {
    let systemPrompt = "";
    const provider: LlmProvider = {
      complete: async (request) => {
        systemPrompt = request.messages[0]?.content ?? "";
        return {
          model: "deepseek-flash",
          content: "直接回答",
          finishReason: "stop",
        };
      },
    };
    const session = new AgentChatSession({
      provider,
      providerLabel: "DeepSeek",
      model: "deepseek-flash",
      systemPrompt: "测试截止日期策略",
      tools: [],
    });

    await session.send("截至2025年3月1日，某公司CEO是谁？");

    expect(systemPrompt).toContain("本题带明确截止日期（2025-03-01）");
    expect(systemPrompt).toContain(
      "快照/存档/页面历史/历史版本/缓存",
    );
    expect(systemPrompt).toContain("证据日期");
    expect(systemPrompt).toContain("不得写成截止日的精确值");
    expect(systemPrompt).toContain("证据覆盖度");
    expect(systemPrompt).toContain("仍缺失的维度要换关键词");
  });
});
