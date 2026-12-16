import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createDefaultJinaFetchProvider,
  WebFetchProviderError,
} from "../../../src/plugins/web/index.js";

describe("Jina Reader fetch", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("requests Jina with the target URL and maps metadata from the body", async () => {
    let url = "";
    let init: RequestInit | undefined;
    const provider = createDefaultJinaFetchProvider(
      { baseUrl: "https://r.jina.ai" },
      async (input, requestInit) => {
        url = input;
        init = requestInit;
        return new Response(
          "Title: Example Title\n\nURL Source: https://example.com/a\n\nMarkdown Content:\n# Heading\nBody text",
          { status: 200 },
        );
      },
    );

    const page = await provider.fetch({ url: "https://example.com/a" });

    expect(url).toBe("https://r.jina.ai/https://example.com/a");
    expect(init?.method).toBe("GET");
    expect(init?.headers).toMatchObject({
      Accept: "text/markdown, text/plain;q=0.9, */*;q=0.8",
      "X-Return-Format": "markdown",
    });
    expect(init?.headers).not.toHaveProperty("Authorization");
    expect(page).toMatchObject({
      providerId: "jina",
      url: "https://example.com/a",
      title: "Example Title",
      content: "# Heading\nBody text",
      publishedAt: null,
    });
  });

  it("uses the API key when present and prefers response headers", async () => {
    let headers: unknown;
    const provider = createDefaultJinaFetchProvider(
      { apiKey: "jina-key" },
      async (_input, init) => {
        headers = init?.headers;
        return new Response("# Heading\nBody", {
          status: 200,
          headers: {
            "x-title": "Header Title",
            "x-url": "https://example.com/final",
            "x-published-time": "2026-01-02T03:04:05Z",
          },
        });
      },
    );

    const page = await provider.fetch({ url: "https://example.com/a" });

    expect(headers).toMatchObject({
      Authorization: "Bearer jina-key",
    });
    expect(page).toMatchObject({
      url: "https://example.com/final",
      title: "Header Title",
      publishedAt: "2026-01-02T03:04:05Z",
    });
  });

  it("treats an empty response as empty_content", async () => {
    const provider = createDefaultJinaFetchProvider(
      { baseUrl: "https://r.jina.ai" },
      async () => new Response("   ", { status: 200 }),
    );

    await expect(
      provider.fetch({ url: "https://example.com/a" }),
    ).rejects.toMatchObject<Partial<WebFetchProviderError>>({
      providerId: "jina",
      code: "empty_content",
    });
  });

  it("throws a retryable error on 429", async () => {
    const provider = createDefaultJinaFetchProvider(
      { baseUrl: "https://r.jina.ai" },
      async () =>
        new Response("Rate limit exceeded", { status: 429 }),
    );

    await expect(
      provider.fetch({ url: "https://example.com/a" }),
    ).rejects.toMatchObject<Partial<WebFetchProviderError>>({
      providerId: "jina",
      status: 429,
      retryable: true,
    });
  });

  it("works without JINA_API_KEY and rejects credential URLs", async () => {
    vi.stubEnv("JINA_API_KEY", "");
    const provider = createDefaultJinaFetchProvider(
      {},
      async () => new Response("Body", { status: 200 }),
    );

    expect(provider.id).toBe("jina");
    await expect(
      provider.fetch({ url: "https://user:pass@example.com/a" }),
    ).rejects.toThrow("不能包含用户名或密码");
  });
});
