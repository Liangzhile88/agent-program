import { describe, expect, it } from "vitest";

import {
  createOrderedFetchProvider,
  FetchAllProvidersFailedError,
  WebFetchProviderError,
  type FetchProvider,
  type WebDiagnosticEvent,
} from "../../../src/plugins/web/index.js";

const capabilities = {
  maxUrlLength: 8192,
  returnsMarkdown: true,
};

const LONG_CONTENT =
  "This is a complete article body for the fetch fallback tests. ".repeat(5);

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
        content: LONG_CONTENT,
      };
    },
  };
}

function lowQuality(
  id: string,
  calls: { count: number },
  title: string,
  content: string,
): FetchProvider {
  return {
    id,
    label: id,
    capabilities,
    fetch: async ({ url }) => {
      calls.count += 1;
      return {
        providerId: id,
        url,
        title,
        content,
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
          content: LONG_CONTENT,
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

  it("tries every configured provider when maxProvidersPerCall allows it", async () => {
    const firstCalls = { count: 0 };
    const secondCalls = { count: 0 };
    const thirdCalls = { count: 0 };
    const fourthCalls = { count: 0 };
    const provider = createOrderedFetchProvider({
      providers: [
        failing("first", firstCalls, 503),
        failing("second", secondCalls, 503),
        failing("third", thirdCalls, 503),
        working("fourth", fourthCalls),
      ],
      maxProvidersPerCall: 4,
    });

    const page = await provider.fetch({ url: "https://example.com/page" });

    expect(page.providerId).toBe("fourth");
    expect(firstCalls.count).toBe(1);
    expect(secondCalls.count).toBe(1);
    expect(thirdCalls.count).toBe(1);
    expect(fourthCalls.count).toBe(1);
  });

  it("falls back when the primary returns a challenge page", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const events: WebDiagnosticEvent[] = [];
    const provider = createOrderedFetchProvider({
      providers: [
        lowQuality(
          "primary",
          primaryCalls,
          "Just a moment...",
          "Verify you are human to continue. CAPTCHA required.",
        ),
        working("fallback", fallbackCalls),
      ],
      onDiagnostic: (event) => events.push(event),
    });

    const page = await provider.fetch({
      url: "https://example.com/page",
    });

    expect(page.providerId).toBe("fallback");
    expect(primaryCalls.count).toBe(1);
    expect(fallbackCalls.count).toBe(1);
    expect(events).toEqual([
      expect.objectContaining({
        type: "web-fetch-attempt",
        providerId: "primary",
        attempt: 1,
        fallback: false,
        outcome: "low_quality",
        selected: false,
        qualityCode: "challenge_page",
      }),
      expect.objectContaining({
        type: "web-fetch-attempt",
        providerId: "fallback",
        attempt: 2,
        fallback: true,
        outcome: "success",
        selected: true,
      }),
    ]);
  });

  it("falls back when the primary returns too little content", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedFetchProvider({
      providers: [
        lowQuality("primary", primaryCalls, "Short", "Not enough."),
        working("fallback", fallbackCalls),
      ],
    });

    const page = await provider.fetch({
      url: "https://example.com/page",
    });

    expect(page.providerId).toBe("fallback");
    expect(fallbackCalls.count).toBe(1);
  });

  it("returns the best low-quality page when every provider is low quality", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const events: WebDiagnosticEvent[] = [];
    const provider = createOrderedFetchProvider({
      providers: [
        lowQuality(
          "challenge",
          primaryCalls,
          "Just a moment...",
          `Enable JavaScript and complete the captcha. ${"x".repeat(240)}`,
        ),
        lowQuality("short", fallbackCalls, "Short page", "Tiny page."),
      ],
      onDiagnostic: (event) => events.push(event),
    });

    const page = await provider.fetch({
      url: "https://example.com/page",
    });

    expect(page.providerId).toBe("short");
    expect(page.content).toBe("Tiny page.");
    expect(primaryCalls.count).toBe(1);
    expect(fallbackCalls.count).toBe(1);
    expect(events.at(-1)).toMatchObject({
      type: "web-fetch-selected",
      providerId: "short",
      lowQuality: true,
      qualityCode: "insufficient_content",
    });
  });

  it("keeps a low-quality page when the next provider reports 404", async () => {
    const primaryCalls = { count: 0 };
    const fallbackCalls = { count: 0 };
    const provider = createOrderedFetchProvider({
      providers: [
        lowQuality("primary", primaryCalls, "Short", "Short but useful."),
        failing("fallback", fallbackCalls, 404),
      ],
    });

    const page = await provider.fetch({
      url: "https://example.com/page",
    });

    expect(page.providerId).toBe("primary");
    expect(page.content).toBe("Short but useful.");
    expect(fallbackCalls.count).toBe(1);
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