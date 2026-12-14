import { describe, expect, it } from "vitest";

import {
  createOrderedFetchProvider,
  FetchAllProvidersFailedError,
  WebFetchProviderError,
  type FetchProvider,
} from "../../../src/plugins/web/index.js";

const capabilities = {
  maxUrlLength: 8192,
  returnsMarkdown: true,
};

function working(id: string, calls: { count: number }): FetchProvider {
  return {
    id,
    label: id,
    capabilities,
    fetch: async ({ url }) => {
      calls.count += 1;
      return {
        providerId: id,
        url,
        title: "Page",
        content: "content",
      };
    },
  };
}

function failing(
  id: string,
  calls: { count: number },
  status: number,
  code?: string,
): FetchProvider {
  return {
    id,
    label: id,
    capabilities,
    fetch: async () => {
      calls.count += 1;
      throw new WebFetchProviderError(id, "failed", {
        status,
        ...(code === undefined ? {} : { code }),
      });
    },
  };
}

describe("ordered fetch routing", () => {
  it("does not call the fallback when the primary succeeds", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedFetchProvider({
      providers: [
        working("primary", primaryCalls),
        working("fallback", fallbackCalls),
      ],
    });

    const page = await provider.fetch({
      url: "https://example.com/page",
    });

    expect(page.providerId).toBe("primary");
    expect(fallbackCalls.count).toBe(0);
  });

  it("falls back on 429", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedFetchProvider({
      providers: [
        failing("primary", primaryCalls, 429),
        working("fallback", fallbackCalls),
      ],
    });

    const page = await provider.fetch({
      url: "https://example.com/page",
    });

    expect(page.providerId).toBe("fallback");
    expect(primaryCalls.count).toBe(1);
    expect(fallbackCalls.count).toBe(1);
  });

  it("falls back when the primary returns empty content", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedFetchProvider({
      providers: [
        failing("primary", primaryCalls, 200, "empty_content"),
        working("fallback", fallbackCalls),
      ],
    });

    const page = await provider.fetch({
      url: "https://example.com/page",
    });

    expect(page.providerId).toBe("fallback");
  });

  it("does not fall back on 404", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedFetchProvider({
      providers: [
        failing("primary", primaryCalls, 404),
        working("fallback", fallbackCalls),
      ],
    });

    await expect(
      provider.fetch({ url: "https://example.com/missing" }),
    ).rejects.toMatchObject({
      attempts: [
        expect.objectContaining({
          providerId: "primary",
          status: 404,
        }),
      ],
    });
    expect(fallbackCalls.count).toBe(0);
  });

  it("marks a provider unavailable after 401", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedFetchProvider({
      providers: [
        failing("primary", primaryCalls, 401),
        working("fallback", fallbackCalls),
      ],
    });

    await provider.fetch({ url: "https://example.com/page" });
    await provider.fetch({ url: "https://example.com/page" });

    expect(primaryCalls.count).toBe(1);
    expect(fallbackCalls.count).toBe(2);
  });

  it("does not cool down the primary after a URL-specific provider failure", async () => {
    let now = 0;
    const primaryUrls: string[] = [];
    const fallbackCalls = { count: 0 };
    const primary: FetchProvider = {
      id: "primary",
      label: "primary",
      capabilities,
      fetch: async ({ url }) => {
        primaryUrls.push(url);
        if (url.includes("unsupported")) {
          throw new WebFetchProviderError("primary", "failed", {
            code: "provider_failed",
          });
        }
        return {
          providerId: "primary",
          url,
          title: "Page",
          content: "content",
        };
      },
    };
    const provider = createOrderedFetchProvider({
      providers: [primary, working("fallback", fallbackCalls)],
      now: () => now,
    });

    const first = await provider.fetch({
      url: "https://example.com/unsupported",
    });
    expect(first.providerId).toBe("fallback");

    now = 1_000;
    const second = await provider.fetch({ url: "https://example.com/page" });

    expect(second.providerId).toBe("primary");
    expect(primaryUrls).toEqual([
      "https://example.com/unsupported",
      "https://example.com/page",
    ]);
    expect(fallbackCalls.count).toBe(1);
  });

  it("returns structured failures when all providers fail", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedFetchProvider({
      providers: [
        failing("primary", primaryCalls, 429),
        failing("fallback", fallbackCalls, 503),
      ],
    });

    await expect(
      provider.fetch({ url: "https://example.com/page" }),
    ).rejects.toBeInstanceOf(FetchAllProvidersFailedError);

    await expect(
      provider.fetch({ url: "https://example.com/page" }),
    ).rejects.toMatchObject({
      attempts: [
        expect.objectContaining({ providerId: "primary" }),
        expect.objectContaining({ providerId: "fallback" }),
      ],
    });
  });

  it("does not fall back after abort", async () => {
    const controller = new AbortController();
    const fallbackCalls = { count: 0 };
    const aborted: FetchProvider = {
      id: "aborted",
      label: "Aborted",
      capabilities,
      fetch: async () => {
        controller.abort();
        throw new Error("aborted");
      },
    };
    const provider = createOrderedFetchProvider({
      providers: [aborted, working("fallback", fallbackCalls)],
    });

    await expect(
      provider.fetch(
        { url: "https://example.com/page" },
        controller.signal,
      ),
    ).rejects.toThrow("aborted");
    expect(fallbackCalls.count).toBe(0);
  });
});