import { describe, expect, it } from "vitest";

import { LlmProviderError } from "../../../src/core/llm/index.js";
import { createSeedProvider } from "../../../src/plugins/providers/seed.js";

describe("createSeedProvider", () => {
  it("maps text messages and request options to the Seed API", async () => {
    let receivedUrl = "";
    let receivedInit: RequestInit | undefined;
    const provider = createSeedProvider(
      {
        apiKey: "seed-key",
        baseUrl: "https://ark.example.com/api/v3/",
        model: "seed-model",
      },
      async (url, init) => {
        receivedUrl = url;
        receivedInit = init;
        return Response.json({
          model: "seed-model-2026",
          choices: [
            {
              message: { content: "你好，我是豆包。" },
              finish_reason: "stop",
            },
          ],
        });
      },
    );

    const result = await provider.complete({
      messages: [{ role: "user", content: "你好" }],
      temperature: 0.3,
      maxOutputTokens: 200,
    });

    expect(receivedUrl).toBe("https://ark.example.com/api/v3/chat/completions");
    expect(receivedInit?.headers).toEqual({
      Accept: "application/json",
      Authorization: "Bearer seed-key",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(receivedInit?.body))).toMatchObject({
      model: "seed-model",
      messages: [{ role: "user", content: "你好" }],
      temperature: 0.3,
      max_tokens: 200,
    });
    expect(result).toEqual({
      model: "seed-model-2026",
      content: "你好，我是豆包。",
      finishReason: "stop",
    });
  });

  it("maps tools and parses returned tool calls", async () => {
    let requestBody: unknown;
    const provider = createSeedProvider(
      {
        apiKey: "seed-key",
        baseUrl: "https://ark.example.com/api/v3",
        model: "seed-model",
      },
      async (_url, init) => {
        requestBody = JSON.parse(String(init?.body));
        return Response.json({
          model: "seed-model",
          choices: [
            {
              message: {
                content: "",
                tool_calls: [
                  {
                    id: "call-1",
                    type: "function",
                    function: {
                      name: "web-search",
                      arguments: '{"query":"事件来源"}',
                    },
                  },
                ],
              },
              finish_reason: "tool_calls",
            },
          ],
        });
      },
    );

    const result = await provider.complete({
      messages: [
        {
          role: "assistant",
          content: "",
          toolCalls: [
            {
              id: "previous-call",
              name: "web-search",
              arguments: { query: "事件来源" },
            },
          ],
        },
        {
          role: "tool",
          content: '{"results":[]}',
          toolCallId: "previous-call",
          name: "web-search",
        },
      ],
      tools: [
        {
          name: "web-search",
          description: "搜索公开网页",
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" } },
          },
        },
      ],
    });

    expect(requestBody).toMatchObject({
      tools: [
        {
          type: "function",
          function: { name: "web-search" },
        },
      ],
      messages: [
        {
          role: "assistant",
          tool_calls: [
            {
              id: "previous-call",
              type: "function",
              function: {
                name: "web-search",
                arguments: '{"query":"事件来源"}',
              },
            },
          ],
        },
        {
          role: "tool",
          tool_call_id: "previous-call",
        },
      ],
    });
    expect(result.toolCalls).toEqual([
      {
        id: "call-1",
        name: "web-search",
        arguments: { query: "事件来源" },
      },
    ]);
    expect(result.finishReason).toBe("tool_calls");
  });

  it("parses Seed server-sent events", async () => {
    const provider = createSeedProvider(
      {
        apiKey: "seed-key",
        baseUrl: "https://ark.example.com/api/v3",
        model: "seed-model",
      },
      async () =>
        new Response(
          [
            'data: {"choices":[{"delta":{"content":"豆包"}}]}',
            "",
            'data: {"choices":[{"delta":{"content":"回答"},"finish_reason":"stop"}]}',
            "",
            "data: [DONE]",
            "",
          ].join("\n"),
          {
            headers: { "Content-Type": "text/event-stream" },
          },
        ),
    );
    const chunks: string[] = [];
    let finishReason: string | null = null;

    for await (const event of provider.stream?.({
      messages: [{ role: "user", content: "你好" }],
    }) ?? []) {
      if (event.type === "text-delta") {
        chunks.push(event.delta);
      } else if (event.type === "done") {
        finishReason = event.finishReason;
      }
    }

    expect(chunks.join("")).toBe("豆包回答");
    expect(finishReason).toBe("stop");
  });

  it("marks rate-limit errors as retryable", async () => {
    const provider = createSeedProvider(
      {
        apiKey: "seed-key",
        baseUrl: "https://ark.example.com/api/v3",
        model: "seed-model",
      },
      async () =>
        Response.json(
          { error: { message: "rate limit exceeded" } },
          { status: 429 },
        ),
    );

    await expect(
      provider.complete({
        messages: [{ role: "user", content: "你好" }],
      }),
    ).rejects.toMatchObject<Partial<LlmProviderError>>({
      status: 429,
      retryable: true,
    });
  });
});
