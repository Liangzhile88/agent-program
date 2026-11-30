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
});
