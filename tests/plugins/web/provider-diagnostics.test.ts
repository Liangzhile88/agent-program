import { describe, expect, it } from "vitest";

import { createResearchScope } from "../../../src/core/scope/index.js";
import {
  createWebFetchTool,
  FetchProviderRegistry,
  sanitizeDiagnosticText,
  WebFetchProviderError,
  WebSearchProviderError,
  withFetchProviderDiagnostics,
  withSearchProviderDiagnostics,
  type FetchProvider,
  type SearchProvider,
  type WebDiagnosticEvent,
} from "../../../src/plugins/web/index.js";

const BODY_SENTINEL =
  "UNIQUE_PAGE_BODY_SENTINEL that must never appear in diagnostics. ".repeat(
    3,
  );

const fetchProvider: FetchProvider = {
  id: "test-fetch",
  label: "Test Fetch",
  capabilities: {
    maxUrlLength: 8192,
    returnsMarkdown: true,
  },
  fetch: async ({ url }) => ({
    providerId: "test-fetch",
    url,
    title: "TITLE_SENTINEL",
    content: BODY_SENTINEL,
  }),
};

describe("web provider diagnostics", () => {
  it("redacts secrets from diagnostic text", () => {
    const text = sanitizeDiagnosticText(
      "Authorization: Bearer super-secret-token api_key=abc123",
    );

    expect(text).toContain("Bearer ***");
    expect(text).not.toContain("super-secret-token");
    expect(text).not.toContain("abc123");
    expect(sanitizeDiagnosticText("x".repeat(400)).length).toBeLessThan(260);
  });

  it("wraps a single fetch provider without logging page content", async () => {
    const events: WebDiagnosticEvent[] = [];
    const wrapped = withFetchProviderDiagnostics(fetchProvider, (event) =>
      events.push(event),
    );

    const page = await wrapped.fetch({
      url: "https://example.com/private-path?secret=1",
    });

    expect(page.content).toBe(BODY_SENTINEL);
    expect(events).toEqual([
      expect.objectContaining({
        type: "web-fetch-attempt",
        providerId: "test-fetch",
        attempt: 1,
        fallback: false,
        outcome: "success",
        selected: true,
      }),
    ]);
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain("UNIQUE_PAGE_BODY_SENTINEL");
    expect(serialized).not.toContain("TITLE_SENTINEL");
    expect(serialized).not.toContain("private-path");
  });

  it("records fetch error metadata with redacted messages", async () => {
    const events: WebDiagnosticEvent[] = [];
    const failing: FetchProvider = {
      ...fetchProvider,
      fetch: async () => {
        throw new WebFetchProviderError(
          "test-fetch",
          "Authorization: Bearer super-secret-token api_key=abc123",
          { status: 429, code: "rate_limited", retryable: true },
        );
      },
    };
    const wrapped = withFetchProviderDiagnostics(failing, (event) =>
      events.push(event),
    );

    await expect(
      wrapped.fetch({ url: "https://example.com/page" }),
    ).rejects.toThrow();

    expect(events[0]).toMatchObject({
      type: "web-fetch-attempt",
      providerId: "test-fetch",
      outcome: "error",
      selected: false,
      status: 429,
      code: "rate_limited",
      retryable: true,
    });
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain("super-secret-token");
    expect(serialized).not.toContain("abc123");
  });

  it("wraps a single search provider", async () => {
    const events: WebDiagnosticEvent[] = [];
    const searchProvider: SearchProvider = {
      id: "test-search",
      label: "Test Search",
      capabilities: {
        searchTypes: ["web"],
        supportsContent: false,
        supportsDateFilter: false,
        supportsSiteFilter: false,
        supportsLanguageFilter: false,
        minLimit: 1,
        maxLimit: 10,
      },
      search: async (request) => ({
        providerId: "test-search",
        query: request.query,
        results: [
          {
            providerId: "test-search",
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
        billable: true,
      }),
    };
    const wrapped = withSearchProviderDiagnostics(searchProvider, (event) =>
      events.push(event),
    );

    await wrapped.search({
      query: "SENSITIVE_QUERY_SENTINEL",
      limit: 5,
      needContent: false,
      searchType: "web",
    });

    expect(events).toEqual([
      expect.objectContaining({
        type: "web-search-attempt",
        providerId: "test-search",
        attempt: 1,
        fallback: false,
        outcome: "success",
        selected: true,
        resultCount: 1,
        degraded: false,
        droppedFilters: [],
      }),
    ]);
    expect(JSON.stringify(events)).not.toContain("SENSITIVE_QUERY_SENTINEL");
  });

  it("records search error metadata", async () => {
    const events: WebDiagnosticEvent[] = [];
    const failing: SearchProvider = {
      id: "test-search",
      label: "Test Search",
      capabilities: {
        searchTypes: ["web"],
        supportsContent: false,
        supportsDateFilter: false,
        supportsSiteFilter: false,
        supportsLanguageFilter: false,
        minLimit: 1,
        maxLimit: 10,
      },
      search: async () => {
        throw new WebSearchProviderError("test-search", "rate limited", {
          status: 429,
          retryable: true,
        });
      },
    };
    const wrapped = withSearchProviderDiagnostics(failing, (event) =>
      events.push(event),
    );

    await expect(
      wrapped.search({
        query: "test",
        limit: 5,
        needContent: false,
        searchType: "web",
      }),
    ).rejects.toThrow("rate limited");

    expect(events[0]).toMatchObject({
      type: "web-search-attempt",
      outcome: "error",
      selected: false,
      status: 429,
      retryable: true,
    });
  });

  it("emits cache hit and miss diagnostics without content or URL", async () => {
    const events: WebDiagnosticEvent[] = [];
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([fetchProvider]),
      scope: createResearchScope(),
      now: () => new Date("2026-01-02T00:00:00.000Z"),
      onDiagnostic: (event) => events.push(event),
    });

    await tool.execute({ url: "https://example.com/page?token=secret" });
    await tool.execute({ url: "https://example.com/page?token=secret" });

    expect(events).toEqual([
      {
        type: "web-fetch-cache",
        providerId: "test-fetch",
        hit: false,
      },
      {
        type: "web-fetch-cache",
        providerId: "test-fetch",
        hit: true,
      },
    ]);
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain("UNIQUE_PAGE_BODY_SENTINEL");
    expect(serialized).not.toContain("example.com");
    expect(serialized).not.toContain("secret");
  });
});
