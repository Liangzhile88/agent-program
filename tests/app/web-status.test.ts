import { describe, expect, it } from "vitest";

import { inspectWebRuntime } from "../../src/app/tui/web-status.js";

describe("inspectWebRuntime", () => {
  it("reports all configured engines and exact tools", () => {
    const status = inspectWebRuntime(
      {
        webSearch: true,
        webFetch: true,
        webSearchProvider: "auto",
        webFetchProvider: "auto",
      },
      {
        DEEPSEEK_API_KEY: "test",
        SERPER_API_KEY: "test",
        TAVILY_API_KEY: "test",
      },
    );

    expect(status.searchMode).toBe("AUTO");
    expect(status.configuredEngineCount).toBe(3);
    expect(status.engines.map((engine) => engine.configured)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(status.tools).toEqual([
      "web-search",
      "web-fetch",
      "web-assets",
      "web-image-search",
    ]);
  });

  it("does not advertise image search without an image-capable engine", () => {
    const status = inspectWebRuntime(
      {
        webSearch: true,
        webFetch: true,
        webSearchProvider: "auto",
        webFetchProvider: "auto",
      },
      {
        DEEPSEEK_API_KEY: "test",
      },
    );

    expect(status.configuredEngineCount).toBe(1);
    expect(status.tools).toEqual([
      "web-search",
      "web-fetch",
      "web-assets",
    ]);
  });

  it("keeps fetch and assets when search is disabled", () => {
    const status = inspectWebRuntime(
      {
        webSearch: false,
        webFetch: true,
        webSearchProvider: "auto",
        webFetchProvider: "tavily",
      },
      {
        TAVILY_API_KEY: "test",
      },
    );

    expect(status.fetchMode).toBe("TAVILY");
    expect(status.tools).toEqual(["web-fetch", "web-assets"]);
  });
});
