import { describe, expect, it } from "vitest";

import { createDefaultSerperSearchProvider } from "../../../src/plugins/web/index.js";

describe("Serper search", () => {
  it("uses X-API-KEY and maps organic results", async () => {
    let url = "";
    let headers: unknown;
    let body: unknown;
    const provider = createDefaultSerperSearchProvider(
      { apiKey: "serper-key" },
      async (input, init) => {
        url = input;
        headers = init?.headers;
        body = JSON.parse(String(init?.body));
        return Response.json({
          organic: [
            {
              title: "Result",
              link: "https://example.com/a",
              snippet: "Snippet",
              position: 1,
            },
          ],
        });
      },
    );

    const result = await provider.search({
      query: "event",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(url).toBe("https://google.serper.dev/search");
    expect(headers).toMatchObject({ "X-API-KEY": "serper-key" });
    expect(body).toMatchObject({ q: "event", num: 5, gl: "cn", hl: "zh-cn" });
    expect(result.results[0]).toMatchObject({
      providerId: "serper",
      url: "https://example.com/a",
      rankScore: 1,
    });
  });

  it("retries one transient 400 response", async () => {
    let calls = 0;
    const provider = createDefaultSerperSearchProvider(
      { apiKey: "serper-key" },
      async () => {
        calls += 1;

        if (calls === 1) {
          return Response.json(
            { message: "temporary upstream error" },
            { status: 400 },
          );
        }

        return Response.json({
          organic: [
            {
              title: "Result",
              link: "https://example.com/a",
              snippet: "Snippet",
              position: 1,
            },
          ],
        });
      },
    );

    const result = await provider.search({
      query: "event",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(calls).toBe(2);
    expect(result.results[0]?.url).toBe("https://example.com/a");
  });

  it("marks free-account query rejections as failoverable without retrying", async () => {
    let calls = 0;
    const provider = createDefaultSerperSearchProvider(
      { apiKey: "serper-key" },
      async () => {
        calls += 1;
        return Response.json(
          {
            message:
              "Query pattern not allowed for free accounts.",
          },
          { status: 400 },
        );
      },
    );

    await expect(
      provider.search({
        query: "quoted query",
        limit: 5,
        needContent: false,
        searchType: "web",
      }),
    ).rejects.toMatchObject({
      message: "Query pattern not allowed for free accounts.",
      status: 400,
      code: "provider_query_rejected",
    });
    expect(calls).toBe(1);
  });

  it("surfaces top-level provider error messages", async () => {
    let calls = 0;
    const provider = createDefaultSerperSearchProvider(
      { apiKey: "serper-key" },
      async () => {
        calls += 1;
        return Response.json(
          { message: "Invalid query", code: "bad_query" },
          { status: 400 },
        );
      },
    );

    await expect(
      provider.search({
        query: "event",
        limit: 5,
        needContent: false,
        searchType: "web",
      }),
    ).rejects.toMatchObject({
      message: "Invalid query",
      status: 400,
      code: "bad_query",
    });
    expect(calls).toBe(2);
  });
});
