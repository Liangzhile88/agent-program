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

  it("reaches Jina Reader when Tavily and Firecrawl fail", async () => {
    vi.stubEnv("TAVILY_API_KEY", "tavily-key");
    vi.stubEnv("FIRECRAWL_API_KEY", "firecrawl-key");
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://api.tavily.com/extract")) {
          return Response.json({ detail: "quota exceeded" }, { status: 429 });
        }

        if (url.startsWith("https://api.firecrawl.dev/v2/scrape")) {
          return Response.json({ success: false, error: "busy" }, { status: 503 });
        }

        if (url.startsWith("https://r.jina.ai/https://example.com/page")) {
          return new Response(
            "Title: Jina page\n\nURL Source: https://example.com/page\n\nMarkdown Content:\n# Jina page\nJina body.",
            { status: 200 },
          );
        }

        return Response.json({}, { status: 404 });
      },
    );
    const config = parseAppConfig([], {}, false, {
      webSearch: false,
      webFetch: true,
      webFetchProvider: "tavily",
      webFetchFallbackProviders: ["firecrawl", "jina", "direct"],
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
    expect(result.providerId).toBe("jina");
    expect(result.content).toContain("Jina body.");
  });

  it("reaches Direct Fetch when Tavily, Firecrawl and Jina all fail", async () => {
    vi.stubEnv("TAVILY_API_KEY", "tavily-key");
    vi.stubEnv("FIRECRAWL_API_KEY", "firecrawl-key");
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://api.tavily.com/extract")) {
          return Response.json({ detail: "quota exceeded" }, { status: 429 });
        }

        if (url.startsWith("https://api.firecrawl.dev/v2/scrape")) {
          return Response.json({ success: false, error: "busy" }, { status: 503 });
        }

        if (url.startsWith("https://r.jina.ai/")) {
          return new Response("Rate limit exceeded", { status: 429 });
        }

        if (url === "https://example.com/page") {
          return new Response(
            "<html><head><title>Direct page</title></head><body><main><p>Direct body.</p></main></body></html>",
            {
              status: 200,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            },
          );
        }

        return Response.json({}, { status: 404 });
      },
    );
    const config = parseAppConfig([], {}, false, {
      webSearch: false,
      webFetch: true,
      webFetchProvider: "tavily",
      webFetchFallbackProviders: ["firecrawl", "jina", "direct"],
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
    expect(result.providerId).toBe("direct");
    expect(result.content).toContain("Direct body.");
  });

  it("falls back from Serper to Tavily when Serper returns no results", async () => {
    vi.stubEnv("SERPER_API_KEY", "serper-key");
    vi.stubEnv("TAVILY_API_KEY", "tavily-key");
    vi.stubEnv("FIRECRAWL_API_KEY", "firecrawl-key");
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://google.serper.dev/")) {
          return Response.json({ organic: [] });
        }

        if (url.startsWith("https://api.tavily.com/search")) {
          return Response.json({
            results: [
              {
                title: "Tavily result",
                url: "https://example.com/tavily",
                content: "Tavily snippet",
                score: 0.9,
              },
            ],
          });
        }

        return Response.json({}, { status: 404 });
      },
    );
    const config = parseAppConfig([], {}, false, {
      webSearch: true,
      webFetch: false,
      webSearchProvider: "serper",
      webSearchFallbackProviders: ["tavily", "firecrawl"],
    });
    const tool = createConfiguredTools(config).find(
      (candidate) => candidate.name === "web-search",
    );

    expect(tool).toBeDefined();
    const result = (await tool?.execute({
      query: "example",
    })) as {
      providerId: string;
      results: readonly unknown[];
    };

    expect(result.providerId).toBe("tavily");
    expect(result.results).toHaveLength(1);
  });

  it("still reaches Firecrawl when Serper and Tavily return no results", async () => {
    vi.stubEnv("SERPER_API_KEY", "serper-key");
    vi.stubEnv("TAVILY_API_KEY", "tavily-key");
    vi.stubEnv("FIRECRAWL_API_KEY", "firecrawl-key");
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://google.serper.dev/")) {
          return Response.json({ organic: [] });
        }

        if (url.startsWith("https://api.tavily.com/search")) {
          return Response.json({ results: [] });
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
      webSearchFallbackProviders: ["tavily", "firecrawl"],
    });
    const tool = createConfiguredTools(config).find(
      (candidate) => candidate.name === "web-search",
    );

    expect(tool).toBeDefined();
    const result = (await tool?.execute({
      query: "example",
    })) as {
      providerId: string;
      results: readonly unknown[];
    };

    expect(result.providerId).toBe("firecrawl");
    expect(result.results).toHaveLength(1);
  });

  it("reaches DuckDuckGo when paid search providers return no results", async () => {
    vi.stubEnv("SERPER_API_KEY", "serper-key");
    vi.stubEnv("TAVILY_API_KEY", "tavily-key");
    vi.stubEnv("FIRECRAWL_API_KEY", "firecrawl-key");
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://google.serper.dev/")) {
          return Response.json({ organic: [] });
        }

        if (url.startsWith("https://api.tavily.com/search")) {
          return Response.json({ results: [] });
        }

        if (url.startsWith("https://api.firecrawl.dev/v2/search")) {
          return Response.json({ success: true, data: { web: [] } });
        }

        if (url.startsWith("https://html.duckduckgo.com/html/")) {
          return new Response(
            `<div class="result"><h2><a class="result__a" href="https://example.com/ddg">DDG result</a></h2><a class="result__snippet">DDG snippet</a></div>`,
            { status: 200 },
          );
        }

        return Response.json({}, { status: 404 });
      },
    );
    const config = parseAppConfig([], {}, false, {
      webSearch: true,
      webFetch: false,
      webSearchProvider: "serper",
      webSearchFallbackProviders: ["tavily", "firecrawl", "duckduckgo"],
    });
    const tool = createConfiguredTools(config).find(
      (candidate) => candidate.name === "web-search",
    );

    expect(tool).toBeDefined();
    const result = (await tool?.execute({
      query: "example",
    })) as {
      providerId: string;
      results: readonly unknown[];
    };

    expect(result.providerId).toBe("duckduckgo");
    expect(result.results).toHaveLength(1);
  });

  it("reaches 360 when every earlier search provider returns no results", async () => {
    vi.stubEnv("SERPER_API_KEY", "serper-key");
    vi.stubEnv("TAVILY_API_KEY", "tavily-key");
    vi.stubEnv("FIRECRAWL_API_KEY", "firecrawl-key");
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.startsWith("https://google.serper.dev/")) {
          return Response.json({ organic: [] });
        }

        if (url.startsWith("https://api.tavily.com/search")) {
          return Response.json({ results: [] });
        }

        if (url.startsWith("https://api.firecrawl.dev/v2/search")) {
          return Response.json({ success: true, data: { web: [] } });
        }

        if (url.startsWith("https://html.duckduckgo.com/html/")) {
          return new Response("<html><body>No results.</body></html>", {
            status: 200,
          });
        }

        if (url.startsWith("https://www.so.com/s?")) {
          return new Response(
            `<li class="res-list"><h3 class="res-title"><a href="https://www.so.com/link?m=x" data-mdurl="https://example.com/so360">360 result</a></h3><p class="res-desc"><span>360 snippet</span></p></li>`,
            { status: 200 },
          );
        }

        return Response.json({}, { status: 404 });
      },
    );
    const config = parseAppConfig([], {}, false, {
      webSearch: true,
      webFetch: false,
      webSearchProvider: "serper",
      webSearchFallbackProviders: [
        "tavily",
        "firecrawl",
        "duckduckgo",
        "360",
      ],
    });
    const tool = createConfiguredTools(config).find(
      (candidate) => candidate.name === "web-search",
    );

    expect(tool).toBeDefined();
    const result = (await tool?.execute({
      query: "example",
    })) as {
      providerId: string;
      results: readonly unknown[];
    };

    expect(result.providerId).toBe("360");
    expect(result.results).toHaveLength(1);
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

  it("reaches a degraded search fallback when filters are unsupported", async () => {
    vi.stubEnv("SERPER_API_KEY", "serper-key");
    vi.stubEnv("TAVILY_API_KEY", "tavily-key");
    vi.stubEnv("FIRECRAWL_API_KEY", "firecrawl-key");
    let tavilyBody: Record<string, unknown> | undefined;
    let firecrawlBody: Record<string, unknown> | undefined;
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);

        if (url.startsWith("https://google.serper.dev/")) {
          return Response.json({ message: "quota exceeded" }, { status: 429 });
        }

        if (url.startsWith("https://api.tavily.com/search")) {
          tavilyBody = JSON.parse(String(init?.body)) as Record<
            string,
            unknown
          >;
          return Response.json({ results: [] });
        }

        if (url.startsWith("https://api.firecrawl.dev/v2/search")) {
          firecrawlBody = JSON.parse(String(init?.body)) as Record<
            string,
            unknown
          >;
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
      webSearchFallbackProviders: ["tavily", "firecrawl"],
    });
    const tool = createConfiguredTools(config).find(
      (candidate) => candidate.name === "web-search",
    );

    expect(tool).toBeDefined();
    const result = (await tool?.execute({
      query: "example",
      filters: {
        languages: ["zh"],
        includeDomains: ["example.com"],
        publishedAfter: "2026-01-01",
      },
    })) as {
      providerId: string;
      results: readonly unknown[];
    };

    expect(result.providerId).toBe("firecrawl");
    expect(result.results).toHaveLength(1);
    expect(tavilyBody).toMatchObject({
      query: "example",
      include_domains: ["example.com"],
      start_date: "2026-01-01",
    });
    expect(firecrawlBody).toMatchObject({ query: "example" });
  });
});