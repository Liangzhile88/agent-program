import { describe, expect, it } from "vitest";

import {
  createResearchGuard,
  extractAnchors,
} from "../../src/app/research-guard.js";

function searchCall(query: string) {
  return {
    id: "call-search",
    name: "web-search",
    arguments: { query },
  };
}

interface SearchResultInput {
  readonly url: string;
  readonly title?: string;
  readonly snippet?: string;
}

function searchOutput(
  results: readonly (string | SearchResultInput)[],
) {
  return {
    providerId: "deepseek",
    query: "query",
    results: results.map((item, index) => {
      const result = typeof item === "string" ? { url: item } : item;
      return {
        source: {
          id: `src_${index}`,
          url: result.url,
          ...(result.title === undefined ? {} : { title: result.title }),
        },
        ...(result.snippet === undefined
          ? {}
          : { snippet: result.snippet }),
      };
    }),
  };
}

describe("research guard", () => {
  it("extracts the entity from a Chinese question", () => {
    expect(extractAnchors("张铁牛在网络上指的是谁？")).toEqual(["张铁牛"]);
    expect(extractAnchors("“沙虫酸奶”是什么梗")).toEqual(["沙虫酸奶"]);
  });

  it("blocks unrelated entity drift", () => {
    const guard = createResearchGuard("张铁牛在网络上指的是谁？");

    expect(
      guard.beforeCall?.(searchCall("张铁牛 梗 网络 指谁"))?.allow,
    ).toBe(true);
    guard.afterCall?.(
      searchCall("张铁牛 梗 网络 指谁"),
      searchOutput(["https://example.com/a"]),
    );

    const decision = guard.beforeCall?.(
      searchCall("John Ternus named Apple CEO"),
    );

    expect(decision?.allow).toBe(false);
    expect(decision?.errorType).toBe("query_drift");
  });

  it("allows follow-up searches for entities discovered in results", () => {
    const guard = createResearchGuard(
      "“甲说法 乙说法 丙说法”这个网络观点最早提出者的学历",
    );
    const first = searchCall("甲说法 乙说法 丙说法");
    expect(guard.beforeCall?.(first)?.allow).toBe(true);
    guard.afterCall?.(
      first,
      searchOutput([
        {
          url: "https://example.com/shao",
          title: "林小北：子概念理论提出者",
          snippet: "林小北是英语博主，后转型健身内容。",
        },
      ]),
    );

    expect(
      guard.beforeCall?.(searchCall("林小北 学历 毕业 院校"))?.allow,
    ).toBe(true);
  });

  it("allows follow-up searches for entities discovered in fetched pages", () => {
    const guard = createResearchGuard(
      "“甲说法 乙说法 丙说法”这个网络观点最早提出者的学历",
    );
    guard.afterCall?.(
      {
        id: "call-fetch",
        name: "web-fetch",
        arguments: { url: "https://example.com/article" },
      },
      {
        ok: true,
        title: "林小北谈子概念理论",
        content: "林小北毕业于某大学。",
        source: {
          id: "src",
          url: "https://example.com/article",
          title: "林小北谈子概念理论",
        },
      },
    );

    expect(
      guard.beforeCall?.(searchCall("林小北 某大学 学历"))?.allow,
    ).toBe(true);
  });

  it("still blocks queries without a discovered entity", () => {
    const guard = createResearchGuard(
      "“甲说法 乙说法 丙说法”这个网络观点最早提出者的学历",
    );
    const first = searchCall("甲说法 乙说法 丙说法");
    guard.beforeCall?.(first);
    guard.afterCall?.(
      first,
      searchOutput([
        {
          url: "https://example.com/shao",
          title: "林小北：子概念理论提出者",
          snippet: "林小北是英语博主。",
        },
      ]),
    );

    const decision = guard.beforeCall?.(
      searchCall("John Ternus named Apple CEO"),
    );

    expect(decision?.allow).toBe(false);
  });

  it("stops after two searches without new URLs", () => {
    const guard = createResearchGuard("张铁牛在网络上指的是谁？");

    guard.beforeCall?.(searchCall("张铁牛 梗 网络"));
    expect(
      guard.afterCall?.(
        searchCall("张铁牛 梗 网络"),
        searchOutput([]),
      )?.stop,
    ).not.toBe(true);

    guard.beforeCall?.(searchCall("张铁牛 网红 主播"));
    expect(
      guard.afterCall?.(
        searchCall("张铁牛 网红 主播"),
        searchOutput([]),
      )?.stop,
    ).toBe(true);
  });

  it("allows more no-progress searches when configured", () => {
    const guard = createResearchGuard("张铁牛在网络上指的是谁？", {
      maxConsecutiveNoProgress: 4,
    });
    const queries = [
      "张铁牛 梗 网络",
      "张铁牛 网红 主播",
      "张铁牛 介绍 资料",
    ];

    for (const query of queries) {
      const call = searchCall(query);
      expect(guard.beforeCall?.(call)?.allow).toBe(true);
      expect(guard.afterCall?.(call, searchOutput([]))?.stop).not.toBe(
        true,
      );
    }

    const fourth = searchCall("张铁牛 相关 信息");
    expect(guard.beforeCall?.(fourth)?.allow).toBe(true);
    expect(guard.afterCall?.(fourth, searchOutput([]))?.stop).toBe(true);
  });

  it("stops at the candidate URL safety cap", () => {
    const guard = createResearchGuard("张铁牛在网络上指的是谁？", {
      maxCandidateUrls: 1,
    });

    guard.beforeCall?.(searchCall("张铁牛 梗 网络"));
    expect(
      guard.afterCall?.(
        searchCall("张铁牛 梗 网络"),
        searchOutput(["https://example.com/a"]),
      )?.stop,
    ).toBe(true);
  });

  it("does not let blocked queries consume the search budget", () => {
    const guard = createResearchGuard("张铁牛在网络上指的是谁？", {
      maxSearchCalls: 1,
      maxBlockedCalls: 5,
    });
    const first = searchCall("张铁牛 梗 网络 指谁");

    expect(
      guard.beforeCall?.(searchCall("John Ternus named Apple CEO"))?.allow,
    ).toBe(false);
    expect(guard.beforeCall?.(first)?.allow).toBe(true);
    guard.afterCall?.(first, searchOutput([]));
    expect(
      guard.beforeCall?.(searchCall("张铁牛 出处 来源"))?.stop,
    ).toBe(true);
  });

  it("does not charge failed searches or poison duplicate detection", () => {
    const guard = createResearchGuard("张铁牛在网络上指的是谁？", {
      maxSearchCalls: 1,
      maxBlockedCalls: 5,
    });
    const first = searchCall("张铁牛 梗 网络");

    expect(guard.beforeCall?.(first)?.allow).toBe(true);
    // 模拟工具执行抛错：没有 afterCall。
    expect(guard.beforeCall?.(first)?.allow).toBe(true);

    guard.afterCall?.(first, searchOutput([]));
    expect(
      guard.beforeCall?.(searchCall("张铁牛 出处 来源"))?.stop,
    ).toBe(true);
  });


  it("stops once a fetched page exposes the count total field", () => {
    const guard = createResearchGuard("某创作者共计回答多少个问题？");
    const apiFetch = {
      id: "call-fetch-api",
      name: "web-fetch",
      arguments: { url: "https://example.com/api" },
    };
    const decision = guard.afterCall?.(apiFetch, {
      ok: true,
      title: "API",
      content: '{"name":"某创作者","answer\\_count":1200}',
      source: {
        id: "src",
        url: "https://example.com/api",
        title: "API",
      },
    });
    expect(decision?.stop).toBe(true);
    expect(decision?.reason).toContain("数量题目标字段");
    expect(decision?.reason).toContain("1200");
  });

  it("waits for cutoff-dated evidence on dated count questions", () => {
    const guard = createResearchGuard(
      "截止到 2025年3月1日，某创作者共计回答多少个问题？",
    );
    const search = searchCall("某创作者 回答数 主页");
    expect(guard.beforeCall?.(search)?.allow).toBe(true);
    expect(
      guard.afterCall?.(
        search,
        searchOutput([
          {
            url: "https://example.com/profile",
            title: "某创作者 主页",
            snippet: "回答数 1200",
          },
        ]),
      )?.stop,
    ).not.toBe(true);

    const subsetFetch = {
      id: "call-fetch-subset",
      name: "web-fetch",
      arguments: { url: "https://example.com/profile" },
    };
    expect(
      guard.afterCall?.(subsetFetch, {
        ok: true,
        title: "某创作者 主页",
        content: "编辑推荐和精选栏目的回答数 333",
        source: {
          id: "src",
          url: "https://example.com/profile",
          title: "某创作者 主页",
        },
      })?.stop,
    ).not.toBe(true);

    const liveFetch = {
      id: "call-fetch-live",
      name: "web-fetch",
      arguments: { url: "https://example.com/api" },
    };
    expect(
      guard.afterCall?.(liveFetch, {
        ok: true,
        title: "API",
        content: '{"name":"某创作者","answer\\_count":1200}',
        source: {
          id: "src",
          url: "https://example.com/api",
          title: "API",
        },
      })?.stop,
    ).not.toBe(true);

    const snapshotFetch = {
      id: "call-fetch-snapshot",
      name: "web-fetch",
      arguments: { url: "https://example.com/snapshot/20250301" },
    };
    const decision = guard.afterCall?.(snapshotFetch, {
      ok: true,
      title: "历史快照",
      content: "2025年3月1日页面快照：回答数 1180",
      source: {
        id: "src",
        url: "https://example.com/snapshot/20250301",
        title: "历史快照",
      },
    });
    expect(decision?.stop).toBe(true);
    expect(decision?.reason).toContain("1180");
  });

  it("stops dated count questions when undated values conflict", () => {
    const guard = createResearchGuard(
      "截止到 2025年3月1日，某创作者共计回答多少个问题？",
    );
    const fetch = (id: string, url: string, value: number) => ({
      id,
      name: "web-fetch",
      arguments: { url },
      output: {
        ok: true,
        title: "API",
        content: `{"name":"某创作者","answer\\_count":${value}}`,
        source: { id: "src", url, title: "API" },
      },
    });

    const first = fetch("call-1", "https://example.com/api?a=1", 1200);
    expect(guard.afterCall?.(first, first.output)?.stop).not.toBe(true);

    const second = fetch("call-2", "https://example.com/api?a=2", 1180);
    const decision = guard.afterCall?.(second, second.output);
    expect(decision?.stop).toBe(true);
    expect(decision?.reason).toContain("1200");
    expect(decision?.reason).toContain("1180");
    expect(decision?.reason).toContain("较早/较小");
  });

  it("detects bare visible count labels and stops on conflicts", () => {
    const guard = createResearchGuard(
      "截止到 2025年3月1日，某创作者共计回答多少个问题？",
    );
    const fetch = (id: string, url: string, content: string) => ({
      id,
      name: "web-fetch",
      arguments: { url },
      output: {
        ok: true,
        title: "主页",
        content,
        source: { id: "src", url, title: "主页" },
      },
    });

    const first = fetch(
      "call-1",
      "https://example.com/api",
      '{"answer_count":1200}',
    );
    expect((guard.afterCall?.(first, first.output) as { stop?: boolean } | undefined)?.stop)
      .not.toBe(true);

    const second = fetch(
      "call-2",
      "https://example.com/profile",
      "动态 回答 1,180 视频 38",
    );
    const decision = guard.afterCall?.(second, second.output);
    expect(decision?.stop).toBe(true);
    expect(decision?.reason).toContain("1200");
    expect(decision?.reason).toContain("1,180");
  });

  it("stops dated count questions after two consistent undated fetches", () => {
    const guard = createResearchGuard(
      "截止到 2025年3月1日，某创作者共计回答多少个问题？",
    );
    const fetch = (id: string, url: string) => ({
      id,
      name: "web-fetch",
      arguments: { url },
      output: {
        ok: true,
        title: "API",
        content: '{"name":"某创作者","answer\\_count":1200}',
        source: { id: "src", url, title: "API" },
      },
    });

    const first = fetch("call-1", "https://example.com/api");
    const firstDecision = guard.afterCall?.(first, first.output);
    expect((firstDecision as { stop?: boolean } | undefined)?.stop).not.toBe(
      true,
    );

    const second = fetch("call-2", "https://example.com/profile");
    const decision = guard.afterCall?.(second, second.output);
    expect(decision?.stop).toBe(true);
    expect(decision?.reason).toContain("1200");
    expect(decision?.reason).toContain("多个抓取结果一致");
  });

  it("stops once an origin candidate and education clue appear together", () => {
    const guard = createResearchGuard(
      "“甲说法 乙说法 丙说法”这个网络观点最早提出者的学历",
    );
    const first = searchCall("甲说法 乙说法 丙说法 最早 提出者");
    expect(guard.beforeCall?.(first)?.allow).toBe(true);
    expect(
      guard.afterCall?.(
        first,
        searchOutput([
          {
            url: "https://example.com/a",
            title: "甲说法 乙说法 丙说法",
            snippet:
              "该网络观点由博主林小北提出，林小北是英语博主。",
          },
        ]),
      )?.stop,
    ).not.toBe(true);

    const second = searchCall("林小北 学历 毕业 院校");
    expect(guard.beforeCall?.(second)?.allow).toBe(true);
    const decision = guard.afterCall?.(
      second,
      searchOutput([
        {
          url: "https://example.com/b",
          title: "林小北资料",
          snippet: "林小北是某大学的，高学历，QS前100的海外名校。",
        },
      ]),
    );
    expect(decision?.stop).toBe(true);
    expect(decision?.reason).toContain("林小北");
    expect(decision?.reason).toContain("出处题目标字段");
  });

  it("links the education clue to the attributed candidate without treating title labels as people", () => {
    const guard = createResearchGuard(
      "“甲说法 乙说法 丙说法”这个网络观点最早提出者的学历",
    );
    const call = searchCall("甲说法 乙说法 丙说法 最早 提出者 出处");
    expect(guard.beforeCall?.(call)?.allow).toBe(true);
    const decision = guard.afterCall?.(
      call,
      searchOutput([
        {
          url: "https://example.com/news",
          title: "特稿：某领域多个说法百家争鸣",
          snippet:
            "18岁大学生周小明10月发布短视频，让“甲说法”一词走红。",
        },
      ]),
    );
    expect(decision?.stop).toBe(true);
    expect(decision?.reason).toContain("周小明");
    expect(decision?.reason).not.toContain("特稿");
  });

  it("extends the search allowance only when a search finds new URLs", () => {
    const guard = createResearchGuard("张铁牛在网络上指的是谁？", {
      initialSearchCalls: 2,
      maxSearchCalls: 4,
      progressSearchBonus: 1,
      maxConsecutiveNoProgress: 10,
      maxCandidateUrls: 100,
    });
    for (let index = 1; index <= 4; index += 1) {
      const call = searchCall(`张铁牛 搜索 ${index}`);
      expect(guard.beforeCall?.(call)?.allow).toBe(true);
      expect(
        guard.afterCall?.(
          call,
          searchOutput([`https://example.com/${index}`]),
        )?.stop,
      ).not.toBe(true);
    }

    const extra = guard.beforeCall?.(searchCall("张铁牛 搜索 5"));
    expect(extra?.allow).toBe(false);
    expect(extra?.errorType).toBe("search_budget_exhausted");
    expect(extra?.message).toContain("本轮搜索已达到 4 次");
  });

  it("does not extend the search allowance for zero-result searches", () => {
    const guard = createResearchGuard("张铁牛在网络上指的是谁？", {
      initialSearchCalls: 2,
      maxSearchCalls: 5,
      progressSearchBonus: 1,
      maxConsecutiveNoProgress: 10,
      maxCandidateUrls: 100,
    });
    const first = searchCall("张铁牛 搜索 一");
    expect(guard.beforeCall?.(first)?.allow).toBe(true);
    expect(guard.afterCall?.(first, searchOutput([]))?.stop).not.toBe(
      true,
    );

    const second = searchCall("张铁牛 搜索 二");
    expect(guard.beforeCall?.(second)?.allow).toBe(true);
    expect(guard.afterCall?.(second, searchOutput([]))?.stop).not.toBe(
      true,
    );

    const third = guard.beforeCall?.(searchCall("张铁牛 搜索 三"));
    expect(third?.allow).toBe(false);
    expect(third?.errorType).toBe("search_budget_exhausted");
    expect(third?.message).toContain("本轮搜索已达到 2 次");
  });

  it("blocks a duplicate query after it succeeds", () => {
    const guard = createResearchGuard("张铁牛在网络上指的是谁？");
    const first = searchCall("张铁牛 梗 网络");

    expect(guard.beforeCall?.(first)?.allow).toBe(true);
    guard.afterCall?.(first, searchOutput([]));
    expect(guard.beforeCall?.(first)?.errorType).toBe("duplicate_query");
  });

  it("stops early once the required evidence dimensions are covered", () => {
    const guard = createResearchGuard(
      "截至2025年3月1日，某公司CEO是谁？",
    );
    const fetch = {
      id: "call-fetch",
      name: "web-fetch",
      arguments: { url: "https://corp.example/snapshot" },
    };
    const decision = guard.afterCall?.(fetch, {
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

    expect(decision?.stop).toBe(true);
    expect(decision?.reason).toContain("证据已覆盖题目关键维度");
    expect(decision?.reason).toContain("时间/截止日期");
  });

  it("does not stop while a required dimension is still missing", () => {
    const guard = createResearchGuard(
      "截至2025年3月1日，某公司CEO是谁？",
    );
    const fetch = {
      id: "call-fetch",
      name: "web-fetch",
      arguments: { url: "https://corp.example/about" },
    };
    const decision = guard.afterCall?.(fetch, {
      ok: true,
      title: "公司介绍",
      content: "某公司CEO为张三。",
      publishedAt: "2025-03-02",
      source: {
        id: "src",
        url: "https://corp.example/about",
        title: "公司介绍",
      },
    });

    expect(decision?.stop).not.toBe(true);
  });

  it("continues varied searches while coverage is partial within allowance", () => {
    const guard = createResearchGuard("“沙虫酸奶”的原料是什么？", {
      initialSearchCalls: 3,
      maxSearchCalls: 3,
      progressSearchBonus: 1,
      maxConsecutiveNoProgress: 1,
      maxCandidateUrls: 100,
    });
    const first = searchCall("沙虫酸奶 原料");
    expect(
      guard.afterCall?.(
        first,
        searchOutput([
          {
            url: "https://one.example/a",
            title: "沙虫酸奶资料",
            snippet: "沙虫酸奶的主要原料是某种配料。",
          },
        ]),
      )?.stop,
    ).not.toBe(true);

    const second = searchCall("沙虫酸奶 配料");
    expect(
      guard.afterCall?.(second, searchOutput([]))?.stop,
    ).not.toBe(true);

    const third = searchCall("沙虫酸奶 成分");
    const decision = guard.afterCall?.(third, searchOutput([]));
    expect(decision?.stop).toBe(true);
    expect(decision?.reason).toContain("连续搜索没有发现新的结果 URL");
  });

  it("strips cutoff prefixes from anchors and allows time-evidence variants", () => {
    expect(extractAnchors("截至2025年3月1日，某公司CEO是谁？")).toEqual([
      "某公司CEO",
    ]);

    const guard = createResearchGuard(
      "截至2025年3月1日，某公司CEO是谁？",
      { maxConsecutiveNoProgress: 5 },
    );
    const base =
      `某公司 CEO ${"相关资料 ".repeat(10)}2025年3月1日`;
    const first = searchCall(base);
    expect(guard.beforeCall?.(first)?.allow).toBe(true);
    guard.afterCall?.(first, searchOutput([]));

    const snapshot = searchCall(`${base} 快照`);
    expect(guard.beforeCall?.(snapshot)?.allow).toBe(true);
    guard.afterCall?.(snapshot, searchOutput([]));

    const archive = searchCall("某公司 CEO 存档 页面历史 历史版本");
    expect(guard.beforeCall?.(archive)?.allow).toBe(true);
  });
});
