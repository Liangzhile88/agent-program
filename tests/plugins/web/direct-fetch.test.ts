import { describe, expect, it } from "vitest";

import {
  createDefaultDirectFetchProvider,
  WebFetchProviderError,
} from "../../../src/plugins/web/index.js";

describe("Direct fetch", () => {
  it("fetches HTML directly and extracts readable text", async () => {
    let url = "";
    let init: RequestInit | undefined;
    const html = `<!doctype html>
<html>
<head>
  <title>Page &amp; Title</title>
  <meta property="article:published_time" content="2026-01-02T03:04:05Z">
  <style>.hidden { display: none; }</style>
</head>
<body>
  <nav>Menu Navigation</nav>
  <main>
    <article>
      <h1>Heading One</h1>
      <p>Hello &amp; welcome <b>bold</b>.</p>
      <ul><li>First item</li><li>Second item</li></ul>
      <script>badScript()</script>
    </article>
  </main>
  <footer>Footer Text</footer>
</body>
</html>`;
    const provider = createDefaultDirectFetchProvider(
      {},
      async (input, requestInit) => {
        url = input;
        init = requestInit;
        return new Response(html, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      },
    );

    const page = await provider.fetch({ url: "https://example.com/a" });

    expect(url).toBe("https://example.com/a");
    expect(init?.method).toBe("GET");
    expect(init?.redirect).toBe("manual");
    expect(page).toMatchObject({
      providerId: "direct",
      url: "https://example.com/a",
      title: "Page & Title",
      publishedAt: "2026-01-02T03:04:05Z",
    });
    expect(page.content).toContain("# Heading One");
    expect(page.content).toContain("Hello & welcome bold.");
    expect(page.content).toContain("- First item");
    expect(page.content).toContain("- Second item");
    expect(page.content).not.toContain("Menu Navigation");
    expect(page.content).not.toContain("Footer Text");
    expect(page.content).not.toContain("badScript");
    expect(page.content).not.toContain(".hidden");
  });

  it("decodes GBK plain text using the charset header", async () => {
    const provider = createDefaultDirectFetchProvider(
      {},
      async () =>
        new Response(new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]), {
          status: 200,
          headers: { "Content-Type": "text/plain; charset=gbk" },
        }),
    );

    const page = await provider.fetch({ url: "https://example.com/gbk" });

    expect(page.content).toBe("中文");
  });

  it("returns JSON response text", async () => {
    const provider = createDefaultDirectFetchProvider(
      {},
      async () =>
        new Response('{"ok":true}', {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    const page = await provider.fetch({ url: "https://example.com/data" });

    expect(page.content).toBe('{"ok":true}');
  });

  it("follows redirects manually and reports the final URL", async () => {
    const requests: string[] = [];
    const provider = createDefaultDirectFetchProvider(
      {},
      async (input) => {
        requests.push(input);

        if (input === "https://example.com/start") {
          return new Response(null, {
            status: 302,
            headers: { Location: "/final" },
          });
        }

        return new Response(
          "<html><head><title>Final</title></head><body><p>Done</p></body></html>",
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      },
    );

    const page = await provider.fetch({ url: "https://example.com/start" });

    expect(requests).toEqual([
      "https://example.com/start",
      "https://example.com/final",
    ]);
    expect(page.url).toBe("https://example.com/final");
    expect(page.title).toBe("Final");
  });

  it("rejects private and credential URLs", async () => {
    const provider = createDefaultDirectFetchProvider(
      {},
      async () => new Response("should not fetch", { status: 200 }),
    );

    await expect(
      provider.fetch({ url: "http://127.0.0.1/admin" }),
    ).rejects.toThrow("不能指向本地或内网地址");
    await expect(
      provider.fetch({ url: "https://user:pass@example.com/a" }),
    ).rejects.toThrow("不能包含用户名或密码");
  });

  it("rejects unsupported content types", async () => {
    const provider = createDefaultDirectFetchProvider(
      {},
      async () =>
        new Response("%PDF-1.7", {
          status: 200,
          headers: { "Content-Type": "application/pdf" },
        }),
    );

    await expect(
      provider.fetch({ url: "https://example.com/file.pdf" }),
    ).rejects.toMatchObject<Partial<WebFetchProviderError>>({
      providerId: "direct",
      code: "unsupported_content",
    });
  });

  it("rejects responses over the byte limit", async () => {
    const provider = createDefaultDirectFetchProvider(
      { maxBytes: 10 },
      async () =>
        new Response("<html><body>too large body</body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
    );

    await expect(
      provider.fetch({ url: "https://example.com/a" }),
    ).rejects.toMatchObject<Partial<WebFetchProviderError>>({
      providerId: "direct",
      code: "response_too_large",
    });
  });

  it("surfaces 404 without retrying", async () => {
    const provider = createDefaultDirectFetchProvider(
      {},
      async () => new Response("missing", { status: 404 }),
    );

    await expect(
      provider.fetch({ url: "https://example.com/missing" }),
    ).rejects.toMatchObject<Partial<WebFetchProviderError>>({
      providerId: "direct",
      status: 404,
      retryable: false,
    });
  });

  it("treats an empty HTML page as empty_content", async () => {
    const provider = createDefaultDirectFetchProvider(
      {},
      async () =>
        new Response("<html><body><script>only script</script></body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
    );

    await expect(
      provider.fetch({ url: "https://example.com/empty" }),
    ).rejects.toMatchObject<Partial<WebFetchProviderError>>({
      providerId: "direct",
      code: "empty_content",
    });
  });
});
