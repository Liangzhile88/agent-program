import { describe, expect, it } from "vitest";

import { compactToolOutputForModel } from "../../src/app/tool-output.js";

describe("compactToolOutputForModel", () => {
  it("keeps only the useful search fields and limits result count", () => {
    const text = "长".repeat(1200);
    const output = {
      providerId: "deepseek",
      query: "张铁牛 网络 指谁",
      filteredCount: 0,
      results: Array.from({ length: 10 }, (_, index) => ({
        source: {
          id: `src_${index}`,
          url: `https://example.com/${index}`,
          title: `结果 ${index}`,
          text,
          publishedAt: null,
        },
        snippet: `摘要 ${index} ${"简".repeat(300)}`,
        summary: text,
        rankScore: 0.8,
        authority: null,
        hasContent: false,
      })),
    };

    const serialized = compactToolOutputForModel(
      {
        id: "call-1",
        name: "web-search",
        arguments: { query: "张铁牛 网络 指谁" },
      },
      output,
    );
    const compact = JSON.parse(serialized) as {
      results: { sourceId: string; snippet: string }[];
      totalResults: number;
      omittedResults: number;
    };

    expect(compact.results).toHaveLength(8);
    expect(compact.totalResults).toBe(10);
    expect(compact.omittedResults).toBe(2);
    expect(compact.results[0]?.sourceId).toBe("src_0");
    expect(compact.results[0]?.snippet.length).toBeLessThanOrEqual(320);
    expect(serialized).not.toContain(`"text"`);
    expect(serialized.length).toBeLessThan(5000);
  });

  it("keeps fetch paging metadata and caps visible content", () => {
    const serialized = compactToolOutputForModel(
      {
        id: "call-3",
        name: "web-fetch",
        arguments: { url: "https://example.com/long" },
      },
      {
        ok: true,
        providerId: "tavily",
        url: "https://example.com/long",
        title: "长页面",
        content: "x".repeat(20_000),
        offset: 0,
        nextOffset: 20_000,
        cached: true,
        totalCharacters: 20_000,
        truncated: true,
        publishedAt: "2026-01-01",
        source: {
          id: "src_1",
          url: "https://example.com/long",
          title: "长页面",
          publishedAt: "2026-01-01",
        },
      },
    );
    const compact = JSON.parse(serialized) as {
      content: string;
      offset: number;
      nextOffset: number | null;
      cached: boolean;
      truncated: boolean;
      totalCharacters: number;
      publishedAt: string | null;
    };

    expect(compact.content).toHaveLength(12_000);
    expect(compact.offset).toBe(0);
    expect(compact.nextOffset).toBe(12_000);
    expect(compact.cached).toBe(true);
    expect(compact.truncated).toBe(true);
    expect(compact.totalCharacters).toBe(20_000);
    expect(compact.publishedAt).toBe("2026-01-01");
  });

  it("preserves OCR text from web-assets images", () => {
    const serialized = compactToolOutputForModel(
      {
        id: "call-2",
        name: "web-assets",
        arguments: { url: "https://example.com/assets/0?ticket=abc" },
      },
      {
        ok: true,
        sourceUrl: "https://example.com/assets/0?ticket=abc",
        images: [
          {
            url: "https://example.com/assets/0?ticket=abc",
            sourceUrl: "https://example.com/assets/0?ticket=abc",
            alt: "",
            contentType: "image/png",
            bytes: 456,
            validation: "http",
            ocrText: "OSIRIS-REx 样本返回舱",
          },
        ],
        skipped: 0,
      },
    );

    expect(serialized).toContain(`"ocrText":"OSIRIS-REx 样本返回舱"`);
  });

  it("preserves text content from web-assets file attachments", () => {
    const serialized = compactToolOutputForModel(
      {
        id: "call-3",
        name: "web-assets",
        arguments: { url: "https://example.com/items.csv" },
      },
      {
        ok: true,
        sourceUrl: "https://example.com/items.csv",
        images: [],
        text: "项目,金额\n服务费,800\n合计,1300",
        skipped: 0,
      },
    );

    expect(serialized).toContain(
      `"text":"项目,金额\\n服务费,800\\n合计,1300"`,
    );
    expect(serialized).toContain(
      `"sourceUrl":"https://example.com/items.csv"`,
    );
  });

  it("retains date clues from search snippets and fetched API data", () => {
    const search = JSON.parse(
      compactToolOutputForModel(
        {
          id: "call-search",
          name: "web-search",
          arguments: { query: "某创作者 回答数" },
        },
        {
          providerId: "serper",
          query: "某创作者 回答数",
          filteredCount: 0,
          results: [
            {
              source: {
                id: "src_1",
                url: "https://example.com/result",
                title: "某创作者资料",
                publishedAt: "2025-03-01",
              },
              snippet: "截至2025年3月1日，累计回答 1180 个问题。",
              summary: "",
              rankScore: 1,
              authority: null,
              hasContent: false,
            },
          ],
        },
      ),
    ) as {
      results: {
        publishedAt: string | null;
        dateClues?: { date: string; context: string }[];
      }[];
    };

    expect(search.results[0]?.publishedAt).toBe("2025-03-01");
    expect(search.results[0]?.dateClues).toEqual([
      expect.objectContaining({ date: "2025-03-01" }),
    ]);
    expect(search.results[0]?.dateClues?.[0]?.context).toContain("1180");

    const fetch = JSON.parse(
      compactToolOutputForModel(
        {
          id: "call-fetch",
          name: "web-fetch",
          arguments: { url: "https://example.com/api" },
        },
        {
          ok: true,
          providerId: "tavily",
          url: "https://example.com/api",
          title: "API",
          content:
            '{"answer_count":1180,"updated_at":"2025-03-01T00:00:00Z"}',
          offset: 0,
          nextOffset: null,
          cached: false,
          totalCharacters: 55,
          truncated: false,
          publishedAt: null,
          source: {
            id: "src_2",
            url: "https://example.com/api",
            title: "API",
            publishedAt: null,
          },
        },
      ),
    ) as { dateClues?: { date: string; context: string }[] };

    expect(fetch.dateClues).toEqual([
      expect.objectContaining({ date: "2025-03-01" }),
    ]);
    expect(fetch.dateClues?.[0]?.context).toContain("updated_at");
  });
});
