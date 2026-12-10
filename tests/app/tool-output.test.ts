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

    expect(compact.results).toHaveLength(5);
    expect(compact.totalResults).toBe(10);
    expect(compact.omittedResults).toBe(5);
    expect(compact.results[0]?.sourceId).toBe("src_0");
    expect(compact.results[0]?.snippet.length).toBeLessThanOrEqual(320);
    expect(serialized).not.toContain(`"text"`);
    expect(serialized.length).toBeLessThan(5000);
  });
});
