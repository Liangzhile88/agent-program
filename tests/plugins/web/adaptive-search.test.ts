import { describe, expect, it } from "vitest";

import {
  createAdaptiveSearchProvider,
  type SearchProvider,
} from "../../../src/plugins/web/index.js";

const capabilities = {
  searchTypes: ["web"] as const,
  supportsContent: false,
  supportsDateFilter: true,
  supportsSiteFilter: true,
  supportsLanguageFilter: true,
  minLimit: 1,
  maxLimit: 20,
};

const emptyProvider: SearchProvider = {
  id: "empty",
  label: "Empty",
  capabilities,
  search: async (request) => ({
    providerId: "empty",
    query: request.query,
    results: [],
    billable: false,
  }),
};

const fallbackProvider: SearchProvider = {
  id: "fallback",
  label: "Fallback",
  capabilities,
  search: async (request) => ({
    providerId: "fallback",
    query: request.query,
    billable: true,
    results: [
      {
        providerId: "fallback",
        title: "Result",
        url: "https://example.com/result",
        snippet: "Snippet",
        summary: "Summary",
        content: null,
        siteName: "example.com",
        publishedAt: null,
        rankScore: 0.9,
        authority: null,
      },
    ],
  }),
};

describe("adaptive search routing", () => {
  it("falls back when the first provider returns no usable results", async () => {
    const provider = createAdaptiveSearchProvider({
      providers: [emptyProvider, fallbackProvider],
      random: () => 0.5,
    });

    const result = await provider.search({
      query: "event",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(result.providerId).toBe("fallback");
    expect(result.results).toHaveLength(1);
  });
});
