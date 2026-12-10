import { describe, expect, it } from "vitest";

import { createResearchScope } from "../../../src/core/scope/index.js";
import {
  createWebSearchTool,
  SearchProviderRegistry,
  type SearchProvider,
  type WebSearchToolResult,
} from "../../../src/plugins/web/index.js";

const provider: SearchProvider = {
  id: "test-search",
  label: "Test Search",
  capabilities: {
    searchTypes: ["web"],
    supportsContent: true,
    supportsDateFilter: true,
    supportsSiteFilter: true,
    supportsLanguageFilter: true,
    minLimit: 1,
    maxLimit: 50,
  },
  search: async (request) => ({
    providerId: "test-search",
    query: request.query,
    billable: true,
    results: [
      {
        providerId: "test-search",
        title: "允许来源",
        url: "https://example.com/article#section",
        snippet: "摘要",
        summary: "完整摘要",
        content: null,
        siteName: "Example",
        publishedAt: "2026-01-01",
        rankScore: 2.1,
        authority: 3,
      },
      {
        providerId: "test-search",
        title: "重复来源",
        url: "https://example.com/article",
        snippet: "重复",
        summary: "重复摘要",
        content: null,
        siteName: "Example",
        publishedAt: "2026-01-01",
        rankScore: 1.9,
        authority: 3,
      },
      {
        providerId: "test-search",
        title: "禁止来源",
        url: "https://blocked.example.com/article",
        snippet: "禁止",
        summary: "禁止摘要",
        content: null,
        siteName: "Blocked",
        publishedAt: null,
        rankScore: 1.8,
        authority: 2,
      },
    ],
  }),
};

describe("web-search Agent Tool", () => {
  it("filters domains, deduplicates URLs and creates SourceDocuments", async () => {
    const registry = new SearchProviderRegistry([provider]);
    const tool = createWebSearchTool({
      registry,
      scope: createResearchScope({
        allowedDomains: ["example.com"],
        blockedDomains: ["blocked.example.com"],
      }),
      now: () => new Date("2026-01-02T00:00:00.000Z"),
    });
    const output = (await tool.execute({
      query: "事件 来源",
      limit: 10,
    })) as WebSearchToolResult;

    expect(output.providerId).toBe("test-search");
    expect(output.results).toHaveLength(1);
    expect(output.filteredCount).toBe(2);
    expect(output.results[0]?.source).toMatchObject({
      url: "https://example.com/article",
      text: "完整摘要",
      retrievedAt: "2026-01-02T00:00:00.000Z",
    });
    expect(output.results[0]?.source.id).toMatch(/^src_[a-f0-9]{20}$/u);
  });

  it("returns summaries only and never embeds full page content", async () => {
    let requestedNeedContent: boolean | undefined;
    const contentProvider: SearchProvider = {
      id: "content-search",
      label: "Content Search",
      capabilities: {
        searchTypes: ["web"],
        supportsContent: true,
        supportsDateFilter: true,
        supportsSiteFilter: true,
        supportsLanguageFilter: true,
        minLimit: 1,
        maxLimit: 50,
      },
      search: async (request) => {
        requestedNeedContent = request.needContent;
        return {
          providerId: "content-search",
          query: request.query,
          billable: true,
          results: [
            {
              providerId: "content-search",
              title: "正文来源",
              url: "https://example.com/full",
              snippet: "短摘要",
              summary: "较长摘要",
              content: "整页正文不应进入工具结果",
              siteName: "Example",
              publishedAt: null,
              rankScore: 1,
              authority: 2,
            },
          ],
        };
      },
    };
    const tool = createWebSearchTool({
      registry: new SearchProviderRegistry([contentProvider]),
      scope: createResearchScope(),
    });
    const output = (await tool.execute({
      query: "正文",
      needContent: true,
    })) as WebSearchToolResult;

    expect(requestedNeedContent).toBe(false);
    expect(output.results[0]?.hasContent).toBe(true);
    expect(output.results[0]?.summary).toBe("较长摘要");
    expect(output.results[0]?.source.text).toBe("较长摘要");
    expect(JSON.stringify(output)).not.toContain("整页正文");
  });
});
