import { describe, expect, it } from "vitest";

import {
  buildEvidenceCoverageStrategyPrompt,
  createEvidenceCoverage,
  extractEvidenceCoveragePlan,
} from "../../src/app/evidence-coverage.js";

describe("evidence coverage", () => {
  it("derives required dimensions and focus terms from the question", () => {
    const dated = extractEvidenceCoveragePlan(
      "截至2025年3月1日，某公司CEO是谁？",
      { anchors: ["某公司CEO"] },
    );
    expect(dated.cutoffDate).toBe("2025-03-01");
    expect(dated.requiresDate).toBe(true);
    expect(dated.dimensions).toEqual(["entity", "time", "source"]);

    const attribute = extractEvidenceCoveragePlan(
      "“沙虫酸奶”的原料是什么？",
      { anchors: ["沙虫酸奶"] },
    );
    expect(attribute.focusTerms).toEqual(["原料"]);
    expect(attribute.dimensions).toEqual([
      "entity",
      "attribute",
      "source",
    ]);
  });

  it("requires independent sources or a fetched page before completing", () => {
    const coverage = createEvidenceCoverage("“沙虫酸奶”的原料是什么？", {
      anchors: ["沙虫酸奶"],
    });
    const search = (url: string) => ({
      providerId: "mock",
      results: [
        {
          source: {
            id: "src",
            url,
            title: "沙虫酸奶资料",
          },
          snippet: "沙虫酸奶的主要原料是某种配料。",
        },
      ],
    });

    expect(
      coverage.observe(
        "web-search",
        search("https://one.example/a"),
      ),
    ).toBeNull();
    expect(coverage.status().missing).toEqual(["source"]);

    const decision = coverage.observe(
      "web-search",
      search("https://two.example/b"),
    );
    expect(decision?.reason).toContain("证据已覆盖题目关键维度");
    expect(decision?.reason).toContain("目标属性");
    expect(coverage.status().complete).toBe(true);
  });

  it("does not complete dated questions until the cutoff date is covered", () => {
    const coverage = createEvidenceCoverage(
      "截至2025年3月1日，某公司CEO是谁？",
      { anchors: ["某公司CEO"] },
    );

    expect(
      coverage.observe("web-fetch", {
        ok: true,
        title: "公司介绍",
        content: "某公司CEO为张三。",
        publishedAt: "2025-03-02",
        source: {
          id: "src",
          url: "https://corp.example/about",
          title: "公司介绍",
        },
      }),
    ).toBeNull();
    expect(coverage.status().missing).toContain("time");

    const decision = coverage.observe("web-fetch", {
      ok: true,
      title: "历史快照",
      content: "某公司CEO为张三。",
      publishedAt: "2025-03-01",
      source: {
        id: "src",
        url: "https://corp.example/snapshot",
        title: "历史快照",
      },
    });
    expect(decision?.reason).toContain("时间/截止日期");
    expect(coverage.status().complete).toBe(true);
  });

  it("requires fetched numeric evidence for count questions", () => {
    const coverage = createEvidenceCoverage(
      "某创作者共计回答多少个问题？",
    );
    const search = (url: string) => ({
      providerId: "mock",
      results: [
        {
          source: {
            id: "src",
            url,
            title: "某创作者主页",
          },
          snippet: "某创作者回答数 1200",
        },
      ],
    });

    expect(
      coverage.observe("web-search", search("https://one.example/a")),
    ).toBeNull();
    expect(
      coverage.observe("web-search", search("https://two.example/b")),
    ).toBeNull();

    const decision = coverage.observe("web-fetch", {
      ok: true,
      title: "API",
      content: '{"name":"某创作者","answer_count":1200}',
      source: {
        id: "src",
        url: "https://api.example/profile",
        title: "API",
      },
    });
    expect(decision?.reason).toContain("关键维度");
  });

  it("builds a generic coverage prompt except for specialized question types", () => {
    const prompt = buildEvidenceCoverageStrategyPrompt(
      "截至2025年3月1日，某公司CEO是谁？",
      { anchors: ["某公司CEO"] },
    );
    expect(prompt).toContain("证据覆盖度");
    expect(prompt).toContain("关键维度：实体/对象、时间/截止日期、来源交叉验证");
    expect(prompt).toContain("仍缺失的维度要换关键词");
    expect(prompt).not.toContain("某公司CEO为张三");

    expect(
      buildEvidenceCoverageStrategyPrompt("某创作者共计回答多少个问题？"),
    ).toBe("");
    expect(
      buildEvidenceCoverageStrategyPrompt(
        "“甲说法 乙说法 丙说法”这个网络观点最早提出者的学历",
      ),
    ).toBe("");
  });
});
