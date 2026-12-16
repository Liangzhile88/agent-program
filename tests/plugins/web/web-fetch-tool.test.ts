import { describe, expect, it } from "vitest";

import { createResearchScope } from "../../../src/core/scope/index.js";
import {
  createOrderedFetchProvider,
  createWebFetchTool,
  FetchProviderRegistry,
  WebFetchProviderError,
  type FetchProvider,
  type WebFetchToolResult,
} from "../../../src/plugins/web/index.js";

const provider: FetchProvider = {
  id: "test-fetch",
  label: "Test Fetch",
  capabilities: {
    maxUrlLength: 8192,
    returnsMarkdown: true,
  },
  fetch: async ({ url }) => ({
    providerId: "test-fetch",
    url,
    title: "测试页面",
    content: "0123456789",
  }),
};

describe("web-fetch Agent Tool", () => {
  it("checks scope, truncates content and creates a source", async () => {
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([provider]),
      scope: createResearchScope({
        allowedDomains: ["example.com"],
      }),
      now: () => new Date("2026-01-02T00:00:00.000Z"),
    });
    const output = (await tool.execute({
      url: "https://example.com/article",
      maxChars: 5,
    })) as WebFetchToolResult;

    expect(output.ok).toBe(true);
    if (!output.ok) {
      throw new Error(output.error);
    }
    expect(output.content).toBe("01234");
    expect(output.offset).toBe(0);
    expect(output.nextOffset).toBe(5);
    expect(output.cached).toBe(false);
    expect(output.truncated).toBe(true);
    expect(output.totalCharacters).toBe(10);
    expect(output.publishedAt).toBeNull();
    expect(output.source).toMatchObject({
      url: "https://example.com/article",
      title: "测试页面",
      text: "01234",
      retrievedAt: "2026-01-02T00:00:00.000Z",
    });
    expect(output.source.id).toMatch(/^src_[a-f0-9]{20}$/u);
  });

  it("pages through content with offset", async () => {
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([provider]),
      scope: createResearchScope({
        allowedDomains: ["example.com"],
      }),
    });
    const output = (await tool.execute({
      url: "https://example.com/article",
      offset: 4,
      maxChars: 4,
    })) as WebFetchToolResult;

    expect(output.ok).toBe(true);
    if (!output.ok) {
      throw new Error(output.error);
    }
    expect(output.content).toBe("4567");
    expect(output.offset).toBe(4);
    expect(output.nextOffset).toBe(8);
    expect(output.truncated).toBe(true);
    expect(output.source.text).toBe("4567");
  });

  it("reuses cached page content within the TTL", async () => {
    let calls = 0;
    let current = new Date("2026-01-02T00:00:00.000Z");
    const countingProvider: FetchProvider = {
      ...provider,
      fetch: async ({ url }) => {
        calls += 1;
        return {
          providerId: "test-fetch",
          url,
          title: "测试页面",
          content: "0123456789",
        };
      },
    };
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([countingProvider]),
      scope: createResearchScope({
        allowedDomains: ["example.com"],
      }),
      now: () => current,
    });
    const first = (await tool.execute({
      url: "https://example.com/article",
      maxChars: 5,
    })) as WebFetchToolResult;

    expect(first.ok).toBe(true);
    if (!first.ok) {
      throw new Error(first.error);
    }

    current = new Date("2026-01-02T00:05:00.000Z");

    const second = (await tool.execute({
      url: "https://example.com/article",
      offset: 5,
      maxChars: 5,
    })) as WebFetchToolResult;

    expect(second.ok).toBe(true);
    if (!second.ok) {
      throw new Error(second.error);
    }
    expect(calls).toBe(1);
    expect(second.cached).toBe(true);
    expect(second.content).toBe("56789");
    expect(second.nextOffset).toBeNull();
    expect(second.source.retrievedAt).toBe(
      "2026-01-02T00:00:00.000Z",
    );
  });

  it("refetches after the cache TTL expires", async () => {
    let calls = 0;
    let current = new Date("2026-01-02T00:00:00.000Z");
    const countingProvider: FetchProvider = {
      ...provider,
      fetch: async ({ url }) => {
        calls += 1;
        return {
          providerId: "test-fetch",
          url,
          title: "测试页面",
          content: "0123456789",
        };
      },
    };
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([countingProvider]),
      scope: createResearchScope({
        allowedDomains: ["example.com"],
      }),
      now: () => current,
    });

    await tool.execute({ url: "https://example.com/article" });
    current = new Date("2026-01-02T00:11:00.000Z");

    const output = (await tool.execute({
      url: "https://example.com/article",
    })) as WebFetchToolResult;

    expect(output.ok).toBe(true);
    if (!output.ok) {
      throw new Error(output.error);
    }
    expect(output.cached).toBe(false);
    expect(calls).toBe(2);
  });

  it("retries retryable provider failures", async () => {
    let calls = 0;
    const flakyProvider: FetchProvider = {
      ...provider,
      fetch: async ({ url }) => {
        calls += 1;

        if (calls === 1) {
          throw new WebFetchProviderError(
            "test-fetch",
            "temporary failure",
            { status: 503, retryable: true },
          );
        }

        return {
          providerId: "test-fetch",
          url,
          title: "测试页面",
          content: "retried",
        };
      },
    };
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([flakyProvider]),
      scope: createResearchScope({
        allowedDomains: ["example.com"],
      }),
      maxRetries: 1,
      retryDelayMs: 0,
    });
    const output = (await tool.execute({
      url: "https://example.com/article",
    })) as WebFetchToolResult;

    expect(output.ok).toBe(true);
    expect(calls).toBe(2);
  });

  it("does not replay the whole multi-provider chain on retryable errors", async () => {
    const firstCalls = { count: 0 };
    const secondCalls = { count: 0 };
    const failingProvider = (
      id: string,
      calls: { count: number },
    ): FetchProvider => ({
      id,
      label: id,
      capabilities: { maxUrlLength: 8192, returnsMarkdown: true },
      fetch: async () => {
        calls.count += 1;
        throw new WebFetchProviderError(id, "temporary failure", {
          status: 503,
          retryable: true,
        });
      },
    });
    const provider = createOrderedFetchProvider({
      providers: [
        failingProvider("first", firstCalls),
        failingProvider("second", secondCalls),
      ],
      maxProvidersPerCall: 2,
    });
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([provider]),
      scope: createResearchScope({
        allowedDomains: ["example.com"],
      }),
      maxRetries: 1,
      retryDelayMs: 0,
    });
    const output = (await tool.execute({
      url: "https://example.com/article",
    })) as WebFetchToolResult;

    expect(output.ok).toBe(false);
    expect(firstCalls.count).toBe(1);
    expect(secondCalls.count).toBe(1);
  });

  it("returns actionable failure metadata for missing pages", async () => {
    const missingProvider: FetchProvider = {
      ...provider,
      fetch: async () => {
        throw new WebFetchProviderError("test-fetch", "not found", {
          status: 404,
        });
      },
    };
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([missingProvider]),
      scope: createResearchScope({
        allowedDomains: ["example.com"],
      }),
      maxRetries: 0,
    });
    const output = (await tool.execute({
      url: "https://example.com/missing",
    })) as WebFetchToolResult;

    expect(output.ok).toBe(false);
    if (output.ok) {
      return;
    }
    expect(output.attempts[0]).toMatchObject({
      providerId: "test-fetch",
      status: 404,
      retryable: false,
    });
    expect(output.suggestion).toContain("失效");
  });

  it("rejects URLs outside the research scope", async () => {
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([provider]),
      scope: createResearchScope({
        allowedDomains: ["example.com"],
      }),
    });

    await expect(
      tool.execute({ url: "https://blocked.test/page" }),
    ).rejects.toThrow("不在允许抓取的来源范围内");
  });
});
