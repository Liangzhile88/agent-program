import { describe, expect, it } from "vitest";

import { createDeepSeekProvider } from "../../../src/plugins/providers/deepseek.js";

describe("createDeepSeekProvider", () => {
  it("uses the chat completions endpoint and parses streaming output", async () => {
    let receivedUrl = "";
    let receivedBody: unknown;
    const provider = createDeepSeekProvider(
      {
        apiKey: "deepseek-key",
        baseUrl: "https://api.deepseek.com",
        model: "deepseek-flash",
      },
      async (url, init) => {
        receivedUrl = url;
        receivedBody = JSON.parse(String(init?.body));
        return new Response(
          [
            'data: {"choices":[{"delta":{"content":"你"}}]}',
            "",
            'data: {"choices":[{"delta":{"content":"好"},"finish_reason":"stop"}]}',
            "",
            "data: [DONE]",
            "",
          ].join("\n"),
          {
            headers: { "Content-Type": "text/event-stream" },
          },
        );
      },
    );
    const events = [];

    for await (const event of provider.stream?.({
      model: "deepseek-flash",
      messages: [{ role: "user", content: "你好" }],
    }) ?? []) {
      events.push(event);
    }

    expect(receivedUrl).toBe(
      "https://api.deepseek.com/chat/completions",
    );
    expect(receivedBody).toMatchObject({
      model: "deepseek-flash",
      stream: true,
      messages: [{ role: "user", content: "你好" }],
    });
    expect(events).toEqual([
      { type: "start", model: "deepseek-flash" },
      { type: "text-delta", delta: "你" },
      { type: "text-delta", delta: "好" },
      { type: "done", finishReason: "stop" },
    ]);
  });

  it("sends attached images as multimodal content parts", async () => {
    let receivedBody: any;
    const provider = createDeepSeekProvider(
      {
        apiKey: "deepseek-key",
        baseUrl: "https://api.deepseek.com",
        model: "deepseek-flash",
      },
      async (_url, init) => {
        receivedBody = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({
            model: "deepseek-flash",
            choices: [
              { message: { content: "4" }, finish_reason: "stop" },
            ],
          }),
          { headers: { "Content-Type": "application/json" } },
        );
      },
    );

    const result = await provider.complete({
      messages: [
        {
          role: "user",
          content: "数一下图中有几个骰子",
          images: ["data:image/png;base64,AAAA"],
        },
      ],
    });

    expect(receivedBody.messages[0]).toEqual({
      role: "user",
      content: [
        { type: "text", text: "数一下图中有几个骰子" },
        {
          type: "image_url",
          image_url: { url: "data:image/png;base64,AAAA" },
        },
      ],
    });
    expect(result.content).toBe("4");
  });

  it("retries once without images when the endpoint rejects them", async () => {
    const bodies: any[] = [];
    const fallbacks: { status: number; message: string }[] = [];
    const provider = createDeepSeekProvider(
      {
        apiKey: "deepseek-key",
        baseUrl: "https://api.deepseek.com",
        model: "deepseek-flash",
        onImageFallback: (status, message) => {
          fallbacks.push({ status, message });
        },
      },
      async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));

        if (bodies.length === 1) {
          return new Response(
            JSON.stringify({
              error: { message: "image input is not supported" },
            }),
            {
              status: 400,
              headers: { "Content-Type": "application/json" },
            },
          );
        }

        return new Response(
          JSON.stringify({
            model: "deepseek-flash",
            choices: [
              { message: { content: "纯文本回答" }, finish_reason: "stop" },
            ],
          }),
          { headers: { "Content-Type": "application/json" } },
        );
      },
    );

    const result = await provider.complete({
      messages: [
        {
          role: "user",
          content: "数一下图中有几个骰子",
          images: ["data:image/png;base64,AAAA"],
        },
      ],
    });

    expect(bodies).toHaveLength(2);
    expect(Array.isArray(bodies[0].messages[0].content)).toBe(true);
    expect(bodies[1].messages[0]).toEqual({
      role: "user",
      content: "数一下图中有几个骰子",
    });
    expect(fallbacks).toEqual([
      { status: 400, message: "image input is not supported" },
    ]);
    expect(result.content).toBe("纯文本回答");
  });
});
