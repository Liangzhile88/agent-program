import { describe, expect, it } from "vitest";

import {
  createDefaultDeepSeekFetchProvider,
  WebFetchProviderError,
} from "../../../src/plugins/web/index.js";

describe("DeepSeek web fetch", () => {
  it("maps a fetched Markdown page", async () => {
    let receivedUrl = "";
    let receivedHeaders: unknown;
    let receivedBody: unknown;
    const provider = createDefaultDeepSeekFetchProvider(
      {
        apiKey: "fetch-key",
        baseUrl: "https://api.deepseek.com",
      },
      async (url, init) => {
        receivedUrl = url;
        receivedHeaders = init?.headers;
        receivedBody = JSON.parse(String(init?.body));
        return Response.json({
          title: "Example Article",
          content: "# Example Article\n\nArticle body.",
        });
      },
    );

    const page = await provider.fetch({
      url: "https://example.com/article",
    });

    expect(receivedUrl).toBe(
      "https://api.deepseek.com/v1/tools/fetch",
    );
    expect(receivedHeaders).toMatchObject({
      Authorization: "Bearer fetch-key",
      "Content-Type": "application/json",
    });
    expect(receivedBody).toEqual({
      url: "https://example.com/article",
    });
    expect(page).toEqual({
      providerId: "deepseek",
      url: "https://example.com/article",
      title: "Example Article",
      content: "# Example Article\n\nArticle body.",
      publishedAt: null,
    });
  });

  it("marks 404 responses as non-retryable", async () => {
    const provider = createDefaultDeepSeekFetchProvider(
      {
        apiKey: "fetch-key",
        baseUrl: "https://api.deepseek.com",
      },
      async () =>
        Response.json(
          { error: { message: "page not found", code: "not_found" } },
          { status: 404 },
        ),
    );

    await expect(
      provider.fetch({ url: "https://example.com/missing" }),
    ).rejects.toMatchObject<Partial<WebFetchProviderError>>({
      status: 404,
      retryable: false,
      code: "not_found",
    });
  });

  it("rejects URLs containing credentials", async () => {
    const provider = createDefaultDeepSeekFetchProvider(
      {
        apiKey: "fetch-key",
        baseUrl: "https://api.deepseek.com",
      },
      async () => Response.json({ title: "", content: "unused" }),
    );

    await expect(
      provider.fetch({ url: "https://user:pass@example.com/page" }),
    ).rejects.toThrow("不能包含用户名或密码");
  });
});
