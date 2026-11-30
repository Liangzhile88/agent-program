import { describe, expect, it } from "vitest";

import { createResearchScope } from "../../../src/core/scope/index.js";
import {
  createWebFetchTool,
  FetchProviderRegistry,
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
    expect(output.truncated).toBe(true);
    expect(output.totalCharacters).toBe(10);
    expect(output.source).toMatchObject({
      url: "https://example.com/article",
      title: "测试页面",
      text: "01234",
      retrievedAt: "2026-01-02T00:00:00.000Z",
    });
    expect(output.source.id).toMatch(/^src_[a-f0-9]{20}$/u);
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
