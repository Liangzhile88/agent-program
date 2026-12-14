import { afterEach, describe, expect, it, vi } from "vitest";

import { parseAppConfig } from "../../src/app/config.js";
import { createConfiguredTools } from "../../src/app/tools.js";

function configuredTools(): ReturnType<typeof createConfiguredTools> {
  const config = parseAppConfig([], process.env, false, {
    webSearch: true,
    webFetch: true,
    webSearchProvider: "serper",
    webSearchFallbackProviders: ["deepseek"],
    webFetchProvider: "tavily",
    webFetchFallbackProviders: ["deepseek"],
  });

  return createConfiguredTools(config);
}

function stubProviderKeys(): void {
  vi.stubEnv("SERPER_API_KEY", "serper-key");
  vi.stubEnv("TAVILY_API_KEY", "tavily-key");
  vi.stubEnv("DEEPSEEK_SEARCH_API_KEY", "deepseek-key");
  vi.stubEnv("DEEPSEEK_FETCH_API_KEY", "deepseek-key");
}

describe("configured tools with DeepSeek fallback", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("falls back from Serper to DeepSeek Search on 429", async () => {
    stubProviderKeys();
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://google.serper.dev/")) {
          return Response.json(
            { message: "quota exceeded" },
            { status: 429 },
          );
        }

        if (url.startsWith("https://api.deepseek.com/v1/tools/search")) {
          return Response.json({
            results: [
              {
                title: "Example result",
                url: "https://example.com/result",
                snippet: "Snippet",
                summary: "Summary",
                date: "2026-01-01T00:00:00+00:00",
                authority: 4,
                rerank_score: 1.5,
              },
            ],
          });
        }

        return Response.json({}, { status: 404 });
      },
    );

    const tool = configuredTools().find(
      (candidate) => candidate.name === "web-search",
    );

    expect(tool).toBeDefined();
    const result = (await tool?.execute({
      query: "example",
    })) as {
      providerId: string;
      results: readonly unknown[];
    };

    expect(result.providerId).toBe("deepseek");
    expect(result.results).toHaveLength(1);
  });

  it("falls back from Tavily to DeepSeek Fetch on 429", async () => {
    stubProviderKeys();
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://api.tavily.com/extract")) {
          return Response.json(
            { detail: "quota exceeded" },
            { status: 429 },
          );
        }

        if (url.startsWith("https://api.deepseek.com/v1/tools/fetch")) {
          return Response.json({
            title: "Example page",
            content: "Fetched body.",
          });
        }

        return Response.json({}, { status: 404 });
      },
    );

    const tool = configuredTools().find(
      (candidate) => candidate.name === "web-fetch",
    );

    expect(tool).toBeDefined();
    const result = (await tool?.execute({
      url: "https://example.com/page",
    })) as {
      ok: boolean;
      providerId: string;
      content: string;
    };

    expect(result.ok).toBe(true);
    expect(result.providerId).toBe("deepseek");
    expect(result.content).toBe("Fetched body.");
  });

  it("falls back from Tavily to Firecrawl on a fetch failure", async () => {
    vi.stubEnv("TAVILY_API_KEY", "tavily-key");
    vi.stubEnv("FIRECRAWL_API_KEY", "firecrawl-key");
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://api.tavily.com/extract")) {
          return Response.json(
            { detail: "quota exceeded" },
            { status: 429 },
          );
        }

        if (url.startsWith("https://api.firecrawl.dev/v2/scrape")) {
          return Response.json({
            success: true,
            data: {
              markdown: "# Firecrawl page\nFetched by Firecrawl.",
              metadata: { title: "Firecrawl page" },
            },
          });
        }

        return Response.json({}, { status: 404 });
      },
    );
    const config = parseAppConfig([], {}, false, {
      webSearch: false,
      webFetch: true,
      webFetchProvider: "tavily",
      webFetchFallbackProviders: ["firecrawl"],
    });
    const tool = createConfiguredTools(config).find(
      (candidate) => candidate.name === "web-fetch",
    );

    expect(tool).toBeDefined();
    const result = (await tool?.execute({
      url: "https://example.com/page",
    })) as {
      ok: boolean;
      providerId: string;
      content: string;
    };

    expect(result.ok).toBe(true);
    expect(result.providerId).toBe("firecrawl");
    expect(result.content).toContain("Fetched by Firecrawl");
  });

  it("falls back from Serper to Firecrawl on a query rejection", async () => {
    vi.stubEnv("SERPER_API_KEY", "serper-key");
    vi.stubEnv("FIRECRAWL_API_KEY", "firecrawl-key");
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://google.serper.dev/")) {
          return Response.json(
            {
              message:
                "Query pattern not allowed for free accounts.",
            },
            { status: 400 },
          );
        }

        if (url.startsWith("https://api.firecrawl.dev/v2/search")) {
          return Response.json({
            success: true,
            data: {
              web: [
                {
                  title: "Firecrawl result",
                  description: "Firecrawl snippet",
                  url: "https://example.com/firecrawl",
                  position: 1,
                },
              ],
            },
          });
        }

        return Response.json({}, { status: 404 });
      },
    );
    const config = parseAppConfig([], {}, false, {
      webSearch: true,
      webFetch: false,
      webSearchProvider: "serper",
      webSearchFallbackProviders: ["firecrawl"],
    });
    const tool = createConfiguredTools(config).find(
      (candidate) => candidate.name === "web-search",
    );

    expect(tool).toBeDefined();
    const result = (await tool?.execute({
      query: '"quoted query"',
    })) as {
      providerId: string;
      results: readonly unknown[];
    };

    expect(result.providerId).toBe("firecrawl");
    expect(result.results).toHaveLength(1);
  });
});