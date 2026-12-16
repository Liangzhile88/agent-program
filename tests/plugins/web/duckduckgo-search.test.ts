import { afterEach, describe, expect, it, vi } from "vitest";

import { createDefaultDuckDuckGoSearchProvider } from "../../../src/plugins/web/index.js";

const SAMPLE_HTML = `<!DOCTYPE html>
<html>
<body>
<div class="result results_links web-result">
  <h2 class="result__title">
    <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Farticle%3Fa%3D1%26b%3D2&amp;rut=abc">Example &amp; <b>Title</b></a>
  </h2>
  <a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Farticle">First <b>snippet</b> &amp; details</a>
</div>
<div class="result results_links web-result">
  <h2 class="result__title">
    <a class="result__a" rel="nofollow" href="https://direct.example.org/page">Second &#39;Result&#39;</a>
  </h2>
  <div class="result__snippet">Second snippet</div>
</div>
</body>
</html>`;

describe("DuckDuckGo search", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("posts the query and parses HTML results with redirect decoding", async () => {
    let url = "";
    let init: RequestInit | undefined;
    const provider = createDefaultDuckDuckGoSearchProvider(
      { baseUrl: "https://html.duckduckgo.com" },
      async (input, requestInit) => {
        url = input;
        init = requestInit;
        return new Response(SAMPLE_HTML, {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      },
    );

    const result = await provider.search({
      query: "example query",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(url).toBe("https://html.duckduckgo.com/html/");
    expect(init?.method).toBe("POST");
    expect(String(init?.body)).toBe("q=example+query");
    expect(result.providerId).toBe("duckduckgo");
    expect(result.billable).toBe(false);
    expect(result.results).toHaveLength(2);
    expect(result.results[0]).toMatchObject({
      providerId: "duckduckgo",
      title: "Example & Title",
      url: "https://example.com/article?a=1&b=2",
      snippet: "First snippet & details",
      summary: "First snippet & details",
      siteName: "example.com",
      rankScore: 1,
    });
    expect(result.results[1]).toMatchObject({
      title: "Second 'Result'",
      url: "https://direct.example.org/page",
      snippet: "Second snippet",
      rankScore: 0.5,
    });
  });

  it("applies the requested limit", async () => {
    const provider = createDefaultDuckDuckGoSearchProvider(
      {},
      async () => new Response(SAMPLE_HTML, { status: 200 }),
    );

    const result = await provider.search({
      query: "example",
      limit: 1,
      needContent: false,
      searchType: "web",
    });

    expect(result.results).toHaveLength(1);
    expect(result.results[0]?.url).toBe(
      "https://example.com/article?a=1&b=2",
    );
  });

  it("returns no results for a normal empty result page", async () => {
    const provider = createDefaultDuckDuckGoSearchProvider(
      {},
      async () =>
        new Response(
          "<html><body><div class=\"no-results\">No results found.</div></body></html>",
          { status: 200 },
        ),
    );

    const result = await provider.search({
      query: "nonexistent",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(result.results).toEqual([]);
  });

  it("surfaces a challenge page as a retryable provider error", async () => {
    const provider = createDefaultDuckDuckGoSearchProvider(
      {},
      async () => new Response("", { status: 202 }),
    );

    await expect(
      provider.search({
        query: "example",
        limit: 5,
        needContent: false,
        searchType: "web",
      }),
    ).rejects.toMatchObject({
      providerId: "duckduckgo",
      status: 202,
      code: "provider_challenge",
      retryable: true,
    });
  });

  it("throws a provider error on HTTP 429", async () => {
    const provider = createDefaultDuckDuckGoSearchProvider(
      {},
      async () =>
        new Response(
          "<html><body>Too Many Requests</body></html>",
          { status: 429 },
        ),
    );

    await expect(
      provider.search({
        query: "example",
        limit: 5,
        needContent: false,
        searchType: "web",
      }),
    ).rejects.toMatchObject({
      providerId: "duckduckgo",
      status: 429,
      retryable: true,
    });
  });

  it("works without any API key environment variables", () => {
    vi.stubEnv("DUCKDUCKGO_BASE_URL", "");
    vi.stubEnv("DUCKDUCKGO_TIMEOUT_MS", "");
    const provider = createDefaultDuckDuckGoSearchProvider();

    expect(provider.id).toBe("duckduckgo");
    expect(provider.capabilities).toMatchObject({
      searchTypes: ["web"],
      supportsContent: false,
      maxLimit: 20,
    });
  });
});

describe("DuckDuckGo lite markup", () => {
  it("parses lite result links and snippets", async () => {
    const html = `
<table>
  <tr class="result-link">
    <td><a class="result-link" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Flite.example.com%2Fitem">Lite Title</a></td>
  </tr>
  <tr><td class="result-snippet">Lite snippet</td></tr>
</table>`;
    const provider = createDefaultDuckDuckGoSearchProvider(
      {},
      async () => new Response(html, { status: 200 }),
    );
    const result = await provider.search({
      query: "lite",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(result.results[0]).toMatchObject({
      title: "Lite Title",
      url: "https://lite.example.com/item",
      snippet: "Lite snippet",
    });
  });
});
