import { describe, expect, it } from "vitest";

import { createResearchScope } from "../../../src/core/scope/index.js";
import {
  createAdaptiveFetchProvider,
  createWebFetchTool,
  FetchProviderRegistry,
  type FetchProvider,
  type WebFetchToolResult,
} from "../../../src/plugins/web/index.js";

const capabilities = {
  maxUrlLength: 8192,
  returnsMarkdown: true,
};

const failing: FetchProvider = {
  id: "failing",
  label: "Failing",
  capabilities,
  fetch: async () => {
    throw new Error("failed");
  },
};

const working: FetchProvider = {
  id: "working",
  label: "Working",
  capabilities,
  fetch: async ({ url }) => ({
    providerId: "working",
    url,
    title: "Page",
    content: "content",
  }),
};

describe("adaptive fetch", () => {
  it("falls back to the second provider", async () => {
    const provider = createAdaptiveFetchProvider({
      providers: [failing, working],
    });
    const page = await provider.fetch({
      url: "https://example.com/page",
    });

    expect(page.providerId).toBe("working");
  });

  it("returns a structured failure when all providers fail", async () => {
    const provider = createAdaptiveFetchProvider({
      providers: [failing],
    });
    const tool = createWebFetchTool({
      registry: new FetchProviderRegistry([provider]),
      scope: createResearchScope(),
    });
    const result = (await tool.execute({
      url: "https://example.com/page",
    })) as WebFetchToolResult;

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.attempts[0]?.providerId).toBe("failing");
  });
});
