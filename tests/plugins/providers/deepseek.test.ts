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
});
