import { describe, expect, it } from "vitest";

import { selectFinalizationEvidence } from "../../src/app/finalization-evidence.js";
import type { LlmMessage } from "../../src/core/llm/index.js";

function toolMessage(
  name: string,
  payload: unknown,
): LlmMessage {
  return {
    role: "tool",
    name,
    content: JSON.stringify(payload),
  };
}

describe("selectFinalizationEvidence", () => {
  it("uses current-turn sources, prefers fetched content and caps the count", () => {
    const messages: LlmMessage[] = [
      { role: "system", content: "系统提示" },
      { role: "user", content: "旧问题" },
      toolMessage("web-search", {
        results: [
          {
            source: { url: "https://old.example/1", title: "旧来源" },
            snippet: "旧摘要",
          },
        ],
      }),
      { role: "assistant", content: "" },
      { role: "user", content: "猫 meme 视频" },
      toolMessage("web-search", {
        ok: true,
        providerId: "mock",
        query: "猫 meme 视频",
        results: [
          {
            sourceId: "s1",
            title: "来源 A",
            url: "https://a.example/1",
            snippet: "A 摘要",
          },
          {
            sourceId: "s2",
            title: "来源 B",
            url: "https://b.example/2",
            snippet: "B 摘要",
          },
          {
            sourceId: "s3",
            title: "来源 C",
            url: "https://c.example/3",
            snippet: "C 摘要",
          },
        ],
      }),
      toolMessage("web-fetch", {
        ok: true,
        url: "https://c.example/3",
        title: "来源 C 正文",
        content: "C 的完整正文内容。",
        source: { url: "https://c.example/3", title: "来源 C 正文" },
      }),
    ];

    const evidence = selectFinalizationEvidence(messages, {
      maxSources: 2,
    });
    const text = evidence ?? "";

    expect(text).toContain("[来源 1]");
    expect(text).toContain("[来源 2]");
    expect(text).not.toContain("[来源 3]");
    expect(text).toContain("https://c.example/3");
    expect(text).toContain("C 的完整正文内容");
    expect(text).not.toContain("https://old.example/1");
    expect(text.indexOf("https://c.example/3")).toBeLessThan(
      text.indexOf("https://a.example/1"),
    );
  });

  it("keeps multiple paged chunks of the same fetched URL", () => {
    const messages: LlmMessage[] = [
      { role: "user", content: "长页面问题" },
      toolMessage("web-fetch", {
        ok: true,
        url: "https://a.example/long",
        title: "长页面",
        content: "第一段正文。",
        offset: 0,
        totalCharacters: 12,
        source: { url: "https://a.example/long", title: "长页面" },
      }),
      toolMessage("web-fetch", {
        ok: true,
        url: "https://a.example/long",
        title: "长页面",
        content: "第二段正文。",
        offset: 6,
        totalCharacters: 12,
        source: { url: "https://a.example/long", title: "长页面" },
      }),
    ];

    const text = selectFinalizationEvidence(messages, {
      maxChars: 10_000,
    }) ?? "";

    expect(text).toContain("第一段正文");
    expect(text).toContain("第二段正文");
    expect(text).toContain("起始字符 6");
  });

  it("returns undefined when the turn has no structured sources", () => {
    const messages: LlmMessage[] = [
      { role: "user", content: "没有搜索结果" },
      toolMessage("web-fetch", {
        ok: false,
        errorType: "fetch_failed",
        message: "失败",
      }),
    ];

    expect(selectFinalizationEvidence(messages)).toBeUndefined();
  });
});