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

  it("orders cutoff-matching evidence first and surfaces date clues", () => {
    const messages: LlmMessage[] = [
      {
        role: "user",
        content: "截至 2025年3月1日，某创作者共计回答多少个问题？",
      },
      toolMessage("web-search", {
        ok: true,
        providerId: "mock",
        query: "某创作者 回答数",
        results: [
          {
            sourceId: "live",
            title: "实时主页",
            url: "https://live.example/profile",
            snippet: "当前回答数 1200",
            publishedAt: "2025-03-02",
          },
          {
            sourceId: "snapshot",
            title: "历史快照",
            url: "https://snapshot.example/profile",
            snippet: "截至2025年3月1日，回答数 1180",
            publishedAt: "2025-03-01",
          },
        ],
      }),
    ];

    const text =
      selectFinalizationEvidence(messages, { maxChars: 10_000 }) ?? "";

    expect(text).toContain("题目截止日期：2025-03-01");
    expect(text).toContain("已识别 1 个证据日期与截止日期匹配");
    expect(text).toContain("证据日期对齐：与题目截止日期 2025-03-01 匹配");
    expect(text).toContain("证据日期线索");
    expect(text).toContain("截至2025年3月1日，回答数 1180");
    expect(text.indexOf("https://snapshot.example/profile")).toBeLessThan(
      text.indexOf("https://live.example/profile"),
    );
  });

  it("warns when dated questions have no cutoff-aligned evidence", () => {
    const messages: LlmMessage[] = [
      {
        role: "user",
        content: "截至 2025年3月1日，某公司CEO是谁？",
      },
      toolMessage("web-search", {
        ok: true,
        providerId: "mock",
        query: "某公司 CEO",
        results: [
          {
            sourceId: "live",
            title: "当前资料",
            url: "https://live.example/ceo",
            snippet: "当前 CEO 是某某",
            publishedAt: "2025-03-02",
          },
        ],
      }),
    ];

    const text =
      selectFinalizationEvidence(messages, { maxChars: 10_000 }) ?? "";

    expect(text).toContain("题目截止日期：2025-03-01");
    expect(text).toContain("未识别到与截止日期明确匹配的日期证据");
    expect(text).toContain("证据日期对齐：未发现");
  });
});