import { describe, expect, it } from "vitest";

import { parseAppConfig } from "../../src/app/config.js";

describe("parseAppConfig", () => {
  it("parses the dsh prompt subcommand", () => {
    const config = parseAppConfig(
      ["prompt", "整理", "官方公告"],
      {},
      false,
    );

    expect(config).toMatchObject({
      mode: "once",
      prompt: "整理 官方公告",
    });
  });

  it("rejects prompt without task content", () => {
    expect(() => parseAppConfig(["prompt"], {}, false)).toThrow(
      "prompt 命令需要任务内容",
    );
  });

  it("creates a one-shot request from positional text", () => {
    const config = parseAppConfig(
      ["解释", "事件", "溯源"],
      {},
      false,
    );

    expect(config).toMatchObject({
      mode: "once",
      prompt: "解释 事件 溯源",
      provider: "deepseek",
      temperature: 0.4,
      color: false,
    });
  });

  it("supports provider, model, system prompt and token flags", () => {
    const config = parseAppConfig(
      [
        "--provider",
        "seed",
        "--model",
        "seed-endpoint",
        "--system",
        "简洁回答",
        "--temperature",
        "0.2",
        "--max-tokens",
        "300",
        "你好",
      ],
      {},
      false,
    );

    expect(config).toMatchObject({
      mode: "once",
      prompt: "你好",
      provider: "seed",
      model: "seed-endpoint",
      systemPrompt: "简洁回答",
      temperature: 0.2,
      maxOutputTokens: 300,
    });
  });

  it("forces interactive mode even when text is provided", () => {
    const config = parseAppConfig(
      ["--interactive", "初始问题"],
      {},
      true,
    );

    expect(config.mode).toBe("interactive");
    expect(config.prompt).toBe("初始问题");
  });

  it("enables web-search when a DeepSeek key is available", () => {
    const config = parseAppConfig(
      ["prompt", "查询实时天气"],
      { DEEPSEEK_API_KEY: "key" },
      false,
    );

    expect(config.webSearch).toBe(true);
    expect(config.webSearchDefaultLimit).toBe(5);
  });

  it("allows web-search to be disabled explicitly", () => {
    const config = parseAppConfig(
      ["--no-web-search", "prompt", "普通问题"],
      { DEEPSEEK_API_KEY: "key" },
      false,
    );

    expect(config.webSearch).toBe(false);
  });

  it("enables web-fetch with web tools by default", () => {
    const config = parseAppConfig(
      ["prompt", "读取网页"],
      { DEEPSEEK_API_KEY: "key" },
      false,
    );

    expect(config.webFetch).toBe(true);
  });

  it("allows web-fetch to be disabled independently", () => {
    const config = parseAppConfig(
      ["--no-web-fetch", "prompt", "只搜索"],
      { DEEPSEEK_API_KEY: "key" },
      false,
    );

    expect(config.webSearch).toBe(true);
    expect(config.webFetch).toBe(false);
  });

  it("reserves part of the run token budget for finalization", () => {
    const config = parseAppConfig([], {}, false);

    expect(config.maxTokens).toBe(500_000);
    expect(config.finalizationReserveTokens).toBe(50_000);
    expect(config.maxSources).toBe(20);
    expect(config.maxCandidateUrls).toBe(80);
    expect(config.maxSteps).toBe(14);
    expect(config.maxToolCalls).toBe(40);
  });

  it("reads soft source and hard candidate limits from file config", () => {
    const config = parseAppConfig([], {}, false, {
      maxSources: 30,
      maxCandidateUrls: 80,
    });

    expect(config.maxSources).toBe(30);
    expect(config.maxCandidateUrls).toBe(80);
  });

  it("requires the finalization reserve to be smaller than the run budget", () => {
    expect(() =>
      parseAppConfig([], {}, false, {
        maxTokens: 10_000,
        finalizationReserveTokens: 10_000,
      }),
    ).toThrow("必须小于 maxTokens");
  });

  it("parses ordered fallback providers", () => {
    const config = parseAppConfig([], {}, false, {
      webSearchProvider: "serper",
      webSearchFallbackProviders: [
        "deepseek",
        "DEEPSEEK",
        "tavily",
      ],
      webFetchProvider: "tavily",
      webFetchFallbackProviders: ["deepseek", "tavily"],
    });

    expect(config.webSearchFallbackProviders).toEqual([
      "deepseek",
      "tavily",
    ]);
    expect(config.webFetchFallbackProviders).toEqual(["deepseek"]);
  });

  it("accepts firecrawl as a fetch fallback", () => {
    const config = parseAppConfig([], {}, false, {
      webFetchProvider: "tavily",
      webFetchFallbackProviders: ["firecrawl"],
    });

    expect(config.webFetchFallbackProviders).toEqual(["firecrawl"]);
  });

  it("accepts duckduckgo as a search fallback", () => {
    const config = parseAppConfig([], {}, false, {
      webSearchProvider: "serper",
      webSearchFallbackProviders: ["duckduckgo"],
    });

    expect(config.webSearchFallbackProviders).toEqual(["duckduckgo"]);
  });

  it("accepts 360 as the last search fallback", () => {
    const config = parseAppConfig([], {}, false, {
      webSearchProvider: "serper",
      webSearchFallbackProviders: ["duckduckgo", "360"],
    });

    expect(config.webSearchFallbackProviders).toEqual([
      "duckduckgo",
      "360",
    ]);
  });

  it("accepts jina and direct as fetch fallbacks", () => {
    const config = parseAppConfig([], {}, false, {
      webFetchProvider: "tavily",
      webFetchFallbackProviders: ["firecrawl", "jina", "direct"],
    });

    expect(config.webFetchFallbackProviders).toEqual([
      "firecrawl",
      "jina",
      "direct",
    ]);
  });

  it("rejects unknown fallback providers", () => {
    expect(() =>
      parseAppConfig([], {}, false, {
        webSearchProvider: "serper",
        webSearchFallbackProviders: ["unknown"],
      }),
    ).toThrow("webSearch.fallbackProviders");
  });

  it("rejects fallback providers when the primary is auto", () => {
    expect(() =>
      parseAppConfig([], {}, false, {
        webSearchProvider: "auto",
        webSearchFallbackProviders: ["deepseek"],
      }),
    ).toThrow("不能在 provider 为 auto 时配置");
  });
});
