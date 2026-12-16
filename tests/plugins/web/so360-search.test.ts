import { afterEach, describe, expect, it, vi } from "vitest";

import { createDefaultSo360SearchProvider } from "../../../src/plugins/web/index.js";

const SAMPLE_HTML = `<html><body>
<ul>
<li class="res-list" data-result-pos="1">
  <h3 class="res-title ">
    <a href="https://www.so.com/link?m=opaque" data-mdurl="https://openai.com/" rel="noopener"><em>OpenAI</em> | Research &amp; Deployment</a>
  </h3>
  <p class="res-desc"><span data-result-summary>Talk to us <em>Try</em> ChatGPT &amp; more</span></p>
</li>
<li class="res-list" data-result-pos="2">
  <h3 class="g-title "><a href="https://baike.so.com/doc/123.html"><div>OpenAI 百科</div></a></h3>
  <p class="res-desc">百科摘要</p>
</li>
</ul>
</body></html>`;

describe("360 search", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gets search results and prefers data-mdurl over opaque redirects", async () => {
    let url = "";
    let init: RequestInit | undefined;
    const provider = createDefaultSo360SearchProvider(
      {},
      async (input, requestInit) => {
        url = input;
        init = requestInit;
        return new Response(SAMPLE_HTML, { status: 200 });
      },
    );

    const result = await provider.search({
      query: "OpenAI 官网",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(url).toBe("https://www.so.com/s?q=OpenAI+%E5%AE%98%E7%BD%91");
    expect(init?.method).toBe("GET");
    expect(result.providerId).toBe("360");
    expect(result.billable).toBe(false);
    expect(result.results).toHaveLength(2);
    expect(result.results[0]).toMatchObject({
      providerId: "360",
      title: "OpenAI | Research & Deployment",
      url: "https://openai.com/",
      snippet: "Talk to us Try ChatGPT & more",
      siteName: "openai.com",
      rankScore: 1,
    });
    expect(result.results[1]).toMatchObject({
      title: "OpenAI 百科",
      url: "https://baike.so.com/doc/123.html",
      snippet: "百科摘要",
      rankScore: 0.5,
    });
  });

  it("applies the requested limit", async () => {
    const provider = createDefaultSo360SearchProvider(
      {},
      async () => new Response(SAMPLE_HTML, { status: 200 }),
    );

    const result = await provider.search({
      query: "OpenAI",
      limit: 1,
      needContent: false,
      searchType: "web",
    });

    expect(result.results).toHaveLength(1);
  });

  it("skips opaque redirect links without a target URL", async () => {
    const provider = createDefaultSo360SearchProvider(
      {},
      async () =>
        new Response(
          `<li class="res-list"><h3 class="res-title"><a href="https://www.so.com/link?m=opaque">No target</a></h3></li>`,
          { status: 200 },
        ),
    );

    const result = await provider.search({
      query: "test",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(result.results).toEqual([]);
  });

  it("returns no results for an empty page", async () => {
    const provider = createDefaultSo360SearchProvider(
      {},
      async () =>
        new Response("<html><body><p>抱歉，没有找到相关结果</p></body></html>", {
          status: 200,
        }),
    );

    const result = await provider.search({
      query: "nonexistent",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(result.results).toEqual([]);
  });

  it("throws a retryable provider error on HTTP 429", async () => {
    const provider = createDefaultSo360SearchProvider(
      {},
      async () =>
        new Response("<html>Too Many Requests</html>", { status: 429 }),
    );

    await expect(
      provider.search({
        query: "example",
        limit: 5,
        needContent: false,
        searchType: "web",
      }),
    ).rejects.toMatchObject({
      providerId: "360",
      status: 429,
      retryable: true,
    });
  });

  it("surfaces a verification page as a challenge error", async () => {
    const provider = createDefaultSo360SearchProvider(
      {},
      async () =>
        new Response("<html><title>安全验证中心</title></html>", {
          status: 200,
        }),
    );

    await expect(
      provider.search({
        query: "example",
        limit: 5,
        needContent: false,
        searchType: "web",
      }),
    ).rejects.toMatchObject({
      providerId: "360",
      code: "provider_challenge",
      retryable: true,
    });
  });

  it("works without any API key environment variables", () => {
    vi.stubEnv("SO360_BASE_URL", "");
    vi.stubEnv("SO360_TIMEOUT_MS", "");
    const provider = createDefaultSo360SearchProvider();

    expect(provider.id).toBe("360");
    expect(provider.capabilities).toMatchObject({
      searchTypes: ["web"],
      supportsContent: false,
      maxLimit: 20,
    });
  });
});
