import { describe, expect, it } from "vitest";

import {
  createOrderedSearchProvider,
  WebSearchInputError,
  WebSearchProviderError,
  type SearchHit,
  type SearchProvider,
  type SearchRequest,
  type WebDiagnosticEvent,
} from "../../../src/plugins/web/index.js";

const request: SearchRequest = {
  query: "event",
  limit: 5,
  needContent: false,
  searchType: "web",
};

const capabilities = {
  searchTypes: ["web"] as const,
  supportsContent: false,
  supportsDateFilter: true,
  supportsSiteFilter: true,
  supportsLanguageFilter: true,
  minLimit: 1,
  maxLimit: 20,
};

function hit(providerId: string): SearchHit {
  return {
    providerId,
    title: "Result",
    url: "https://example.com/result",
    snippet: "Snippet",
    summary: "Summary",
    content: null,
    siteName: "example.com",
    publishedAt: null,
    rankScore: 0.9,
    authority: null,
  };
}

function working(id: string, calls: { count: number }): SearchProvider {
  return {
    id,
    label: id,
    capabilities,
    search: async (value) => {
      calls.count += 1;
      return {
        providerId: id,
        query: value.query,
        results: [hit(id)],
        billable: true,
      };
    },
  };
}

function empty(id: string, calls: { count: number }): SearchProvider {
  return {
    id,
    label: id,
    capabilities,
    search: async (value) => {
      calls.count += 1;
      return {
        providerId: id,
        query: value.query,
        results: [],
        billable: false,
      };
    },
  };
}

function failing(
  id: string,
  calls: { count: number },
  status: number,
): SearchProvider {
  return {
    id,
    label: id,
    capabilities,
    search: async () => {
      calls.count += 1;
      throw new WebSearchProviderError(id, "failed", { status });
    },
  };
}

describe("ordered search routing", () => {
  it("does not call the fallback when the primary succeeds", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedSearchProvider({
      providers: [
        working("primary", primaryCalls),
        working("fallback", fallbackCalls),
      ],
    });

    const response = await provider.search(request);

    expect(response.providerId).toBe("primary");
    expect(primaryCalls.count).toBe(1);
    expect(fallbackCalls.count).toBe(0);
  });

  it("falls back on 429", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedSearchProvider({
      providers: [
        failing("primary", primaryCalls, 429),
        working("fallback", fallbackCalls),
      ],
    });

    const response = await provider.search(request);

    expect(response.providerId).toBe("fallback");
    expect(primaryCalls.count).toBe(1);
    expect(fallbackCalls.count).toBe(1);
  });

  it("falls back when the primary returns no results", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedSearchProvider({
      providers: [
        empty("primary", primaryCalls),
        working("fallback", fallbackCalls),
      ],
    });

    const response = await provider.search(request);

    expect(response.providerId).toBe("fallback");
    expect(fallbackCalls.count).toBe(1);
  });

  it("does not fall back on a 400 query error", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedSearchProvider({
      providers: [
        failing("primary", primaryCalls, 400),
        working("fallback", fallbackCalls),
      ],
    });

    await expect(provider.search(request)).rejects.toMatchObject({
      status: 400,
    });
    expect(fallbackCalls.count).toBe(0);
  });

  it("does not fall back on input validation errors", async () => {
    const fallbackCalls = { count: 0 };
    const invalid: SearchProvider = {
      id: "invalid",
      label: "Invalid",
      capabilities,
      search: async () => {
        throw new WebSearchInputError("bad request");
      },
    };
    const provider = createOrderedSearchProvider({
      providers: [invalid, working("fallback", fallbackCalls)],
    });

    await expect(provider.search(request)).rejects.toThrow("bad request");
    expect(fallbackCalls.count).toBe(0);
  });

  it("skips a provider that is cooling down after 429", async () => {
    let now = 0;
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedSearchProvider({
      providers: [
        failing("primary", primaryCalls, 429),
        working("fallback", fallbackCalls),
      ],
      now: () => now,
    });

    await provider.search(request);
    now = 1_000;
    const second = await provider.search(request);

    expect(second.providerId).toBe("fallback");
    expect(primaryCalls.count).toBe(1);
    expect(fallbackCalls.count).toBe(2);
  });

  it("does not fall back after abort", async () => {
    const controller = new AbortController();
    const fallbackCalls = { count: 0 };
    const aborted: SearchProvider = {
      id: "aborted",
      label: "Aborted",
      capabilities,
      search: async (_request, signal) => {
        controller.abort();
        throw signal?.reason ?? new Error("aborted");
      },
    };
    const provider = createOrderedSearchProvider({
      providers: [aborted, working("fallback", fallbackCalls)],
    });

    await expect(
      provider.search(request, controller.signal),
    ).rejects.toThrow();
    expect(fallbackCalls.count).toBe(0);
  });

  it("degrades unsupported filters when falling back instead of skipping", async () => {
    let primaryRequest: SearchRequest | undefined;
    let fallbackRequest: SearchRequest | undefined;
    const primary: SearchProvider = {
      id: "primary",
      label: "Primary",
      capabilities,
      search: async (value) => {
        primaryRequest = value;
        throw new WebSearchProviderError("primary", "rate limited", {
          status: 429,
        });
      },
    };
    const fallback: SearchProvider = {
      id: "fallback",
      label: "Fallback",
      capabilities: {
        ...capabilities,
        supportsDateFilter: false,
        supportsSiteFilter: false,
        supportsLanguageFilter: false,
      },
      search: async (value) => {
        fallbackRequest = value;
        return {
          providerId: "fallback",
          query: value.query,
          results: [hit("fallback")],
          billable: false,
        };
      },
    };
    const provider = createOrderedSearchProvider({
      providers: [primary, fallback],
      maxProvidersPerCall: 2,
    });
    const filters = {
      includeDomains: ["example.com"],
      languages: ["zh"],
      publishedAfter: "2026-01-01",
      exactPhrases: ["exact phrase"],
      excludeTerms: ["spam"],
    };

    const response = await provider.search({
      query: "event",
      limit: 5,
      needContent: false,
      searchType: "web",
      filters,
    });

    expect(response.providerId).toBe("fallback");
    expect(primaryRequest?.filters).toEqual(filters);
    expect(fallbackRequest?.filters).toEqual({
      exactPhrases: ["exact phrase"],
      excludeTerms: ["spam"],
    });
  });

  it("prefers filter-compatible fallbacks before degrading filters", async () => {
    const degradedCalls = { count: 0 };
    const fullFallbackCalls = { count: 0 };
    const provider = createOrderedSearchProvider({
      providers: [
        failing("primary", { count: 0 }, 429),
        {
          id: "degraded",
          label: "Degraded",
          capabilities: { ...capabilities, supportsSiteFilter: false },
          search: async (value) => {
            degradedCalls.count += 1;
            return {
              providerId: "degraded",
              query: value.query,
              results: [hit("degraded")],
              billable: false,
            };
          },
        },
        working("full-fallback", fullFallbackCalls),
      ],
      maxProvidersPerCall: 3,
    });

    const response = await provider.search({
      ...request,
      filters: { includeDomains: ["example.com"] },
    });

    expect(response.providerId).toBe("full-fallback");
    expect(fullFallbackCalls.count).toBe(1);
    expect(degradedCalls.count).toBe(0);
  });

  it("emits provider attempt diagnostics including degraded filters", async () => {
    const events: WebDiagnosticEvent[] = [];
    const fallback: SearchProvider = {
      id: "fallback",
      label: "Fallback",
      capabilities: { ...capabilities, supportsSiteFilter: false },
      search: async (value) => ({
        providerId: "fallback",
        query: value.query,
        results: [hit("fallback")],
        billable: false,
      }),
    };
    const provider = createOrderedSearchProvider({
      providers: [failing("primary", { count: 0 }, 429), fallback],
      maxProvidersPerCall: 2,
      onDiagnostic: (event) => events.push(event),
    });

    await provider.search({
      ...request,
      filters: { includeDomains: ["example.com"] },
    });

    expect(events).toEqual([
      expect.objectContaining({
        type: "web-search-attempt",
        providerId: "primary",
        attempt: 1,
        fallback: false,
        outcome: "error",
        selected: false,
        status: 429,
        degraded: false,
        droppedFilters: [],
      }),
      expect.objectContaining({
        type: "web-search-attempt",
        providerId: "fallback",
        attempt: 2,
        fallback: true,
        outcome: "success",
        selected: true,
        resultCount: 1,
        degraded: true,
        droppedFilters: ["includeDomains"],
      }),
    ]);
  });

  it("clamps limits that exceed a fallback provider maximum", async () => {
    let fallbackRequest: SearchRequest | undefined;
    const provider = createOrderedSearchProvider({
      providers: [
        failing("primary", { count: 0 }, 429),
        {
          id: "small-limit",
          label: "Small Limit",
          capabilities: { ...capabilities, maxLimit: 5 },
          search: async (value) => {
            fallbackRequest = value;
            return {
              providerId: "small-limit",
              query: value.query,
              results: [hit("small-limit")],
              billable: false,
            };
          },
        },
      ],
      maxProvidersPerCall: 2,
    });

    const response = await provider.search({ ...request, limit: 10 });

    expect(response.providerId).toBe("small-limit");
    expect(fallbackRequest?.limit).toBe(5);
  });
});