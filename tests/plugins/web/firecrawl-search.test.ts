import { describe, expect, it } from "vitest";

import {
  createDefaultFirecrawlSearchProvider,
} from "../../../src/plugins/web/index.js";

describe("Firecrawl search", () => {
  it("uses Bearer auth and maps web results", async () => {
    let url = "";
    let headers: unknown;
    let body: unknown;
    const provider = createDefaultFirecrawlSearchProvider(
      { apiKey: "fc-key" },
      async (input, init) => {
        url = input;
        headers = init?.headers;
        body = JSON.parse(String(init?.body));
        return Response.json({
          success: true,
          data: {
            web: [
              {
                title: "Result title",
                description: "Summary text",
                url: "https://example.com/r",
                position: 1,
                metadata: {
                  title: "Metadata title",
                  publishedTime: "2026-03-01",
                },
              },
            ],
          },
        });
      },
    );

    const result = await provider.search({
      query: "test query",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(url).toBe("https://api.firecrawl.dev/v2/search");
    expect(headers).toMatchObject({
      Authorization: "Bearer fc-key",
    });
    expect(body).toMatchObject({
      query: "test query",
      limit: 5,
      sources: [{ type: "web" }],
    });
    expect(result.results[0]).toMatchObject({
      providerId: "firecrawl",
      title: "Metadata title",
      url: "https://example.com/r",
      snippet: "Summary text",
      summary: "Summary text",
      publishedAt: "2026-03-01",
      rankScore: 1,
    });
  });

  it("maps news results with news source", async () => {
    let body: unknown;
    const provider = createDefaultFirecrawlSearchProvider(
      { apiKey: "fc-key" },
      async (_input, init) => {
        body = JSON.parse(String(init?.body));
        return Response.json({
          success: true,
          data: {
            news: [
              {
                title: "News title",
                snippet: "News summary",
                url: "https://example.com/news",
                date: "2026-04-01",
                position: 2,
              },
            ],
          },
        });
      },
    );

    const result = await provider.search({
      query: "news query",
      limit: 3,
      needContent: false,
      searchType: "news",
    });

    expect(body).toMatchObject({
      query: "news query",
      limit: 3,
      sources: [{ type: "news" }],
    });
    expect(result.results[0]).toMatchObject({
      providerId: "firecrawl",
      title: "News title",
      snippet: "News summary",
      publishedAt: "2026-04-01",
      rankScore: 0.5,
    });
  });
});
