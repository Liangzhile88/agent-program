import { describe, expect, it } from "vitest";

import { createDefaultTavilySearchProvider } from "../../../src/plugins/web/index.js";

describe("Tavily search", () => {
  it("uses Bearer auth and maps search results", async () => {
    let headers: unknown;
    let body: unknown;
    const provider = createDefaultTavilySearchProvider(
      {
        apiKey: "tvly-key",
        searchDepth: "basic",
      },
      async (_url, init) => {
        headers = init?.headers;
        body = JSON.parse(String(init?.body));
        return Response.json({
          results: [
            {
              title: "Tavily Result",
              url: "https://example.com/t",
              content: "Summary",
              raw_content: "# Full",
              score: 0.87,
              published_date: "2026-11-01",
            },
          ],
        });
      },
    );

    const result = await provider.search({
      query: "latest news",
      limit: 5,
      needContent: true,
      searchType: "news",
      filters: {
        includeDomains: ["example.com"],
        publishedAfter: "2026-01-01",
      },
    });

    expect(headers).toMatchObject({
      Authorization: "Bearer tvly-key",
    });
    expect(body).toMatchObject({
      query: "latest news",
      search_depth: "basic",
      max_results: 5,
      topic: "news",
      include_raw_content: "markdown",
      include_domains: ["example.com"],
      start_date: "2026-01-01",
    });
    expect(result.results[0]).toMatchObject({
      providerId: "tavily",
      summary: "Summary",
      content: "# Full",
      rankScore: 0.87,
      publishedAt: "2026-11-01",
    });
  });
});
