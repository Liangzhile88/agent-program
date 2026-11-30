import { describe, expect, it } from "vitest";

import {
  createDefaultDeepSeekSearchProvider,
  WebSearchProviderError,
} from "../../../src/plugins/web/index.js";
import { compileSearchQuery } from "../../../src/plugins/web/shared/query.js";

describe("DeepSeek web search", () => {
  it("maps structured filters and response fields", async () => {
    let receivedUrl = "";
    let receivedHeaders: unknown;
    let receivedBody: unknown;
    const provider = createDefaultDeepSeekSearchProvider(
      {
        apiKey: "search-key",
        baseUrl: "https://api.deepseek.com",
        timeoutMs: 5_000,
      },
      async (url, init) => {
        receivedUrl = url;
        receivedHeaders = init?.headers;
        receivedBody = JSON.parse(String(init?.body));
        return Response.json({
          results: [
            {
              rerank_score: 2.4,
              title: "来源标题",
              url: "https://example.com/source",
              snippet: "短摘要",
              summary: "长摘要",
              content: "正文内容",
              site_name: "Example",
              date: "2026-06-01T00:00:00Z",
              authority: 3,
            },
          ],
        });
      },
    );

    const response = await provider.search({
      query: "事件来源",
      originalQuestion: "事件从哪里开始？",
      limit: 5,
      needContent: true,
      searchType: "web",
      filters: {
        includeDomains: ["example.com"],
        excludeTerms: ["广告"],
        languages: ["zh"],
        publishedAfter: "2026-01-01",
      },
    });

    expect(receivedUrl).toBe(
      "https://api.deepseek.com/v1/tools/search",
    );
    expect(receivedHeaders).toMatchObject({
      Authorization: "Bearer search-key",
      "Content-Type": "application/json",
    });
    expect(receivedBody).toMatchObject({
      query: "事件来源 site:example.com -广告 lang:zh after:2026-01-01",
      count: 5,
      ori_question: "事件从哪里开始？",
      need_content: true,
    });
    expect(response.billable).toBe(true);
    expect(response.results[0]).toMatchObject({
      providerId: "deepseek",
      title: "来源标题",
      url: "https://example.com/source",
      content: "正文内容",
      rankScore: 2.4,
      authority: 3,
    });
  });

  it("marks 429 responses as retryable", async () => {
    const provider = createDefaultDeepSeekSearchProvider(
      {
        apiKey: "search-key",
        baseUrl: "https://api.deepseek.com",
      },
      async () =>
        Response.json(
          {
            error: {
              message: "rate limited",
              code: "rate_limit_exceeded",
            },
          },
          { status: 429 },
        ),
    );

    await expect(
      provider.search({
        query: "test",
        limit: 5,
        needContent: false,
        searchType: "web",
      }),
    ).rejects.toMatchObject<Partial<WebSearchProviderError>>({
      status: 429,
      retryable: true,
      code: "rate_limit_exceeded",
    });
  });

  it("rejects compiled queries over 128 characters", () => {
    expect(() =>
      compileSearchQuery({
        query: "a".repeat(120),
        limit: 5,
        needContent: false,
        searchType: "web",
        filters: { includeDomains: ["example.com"] },
      }),
    ).toThrow("不能超过 128");
  });
});
