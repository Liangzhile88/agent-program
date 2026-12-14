import { describe, expect, it } from "vitest";

import {
  createOrderedSearchProvider,
  WebSearchInputError,
  WebSearchProviderError,
  type SearchHit,
  type SearchProvider,
  type SearchRequest,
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
});