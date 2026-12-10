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

function searchOutput(urls: readonly string[]) {
  return {
    providerId: "deepseek",
    query: "query",
    results: urls.map((url, index) => ({
      source: { id: `src_${index}`, url },
    })),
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

    expect(
      guard.beforeCall?.(searchCall("John Ternus named Apple CEO"))?.allow,
    ).toBe(false);
    expect(
      guard.beforeCall?.(searchCall("张铁牛 梗 网络 指谁"))?.allow,
    ).toBe(true);
    expect(
      guard.beforeCall?.(searchCall("张铁牛 出处 来源"))?.stop,
    ).toBe(true);
  });
});
