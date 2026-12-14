import { describe, expect, it } from "vitest";

import {
  createDefaultFirecrawlFetchProvider,
} from "../../../src/plugins/web/index.js";

describe("Firecrawl fetch", () => {
  it("uses the scrape API and maps markdown", async () => {
    let url = "";
    let headers: unknown;
    let body: unknown;
    const provider = createDefaultFirecrawlFetchProvider(
      { apiKey: "fc-key" },
      async (input, init) => {
        url = input;
        headers = init?.headers;
        body = JSON.parse(String(init?.body));
        return Response.json({
          success: true,
          data: {
            markdown: "# Page title\nBody",
            metadata: {
              title: "Page title",
              sourceURL: "https://example.com/a",
              publishedTime: "2026-01-02T03:04:05Z",
            },
          },
        });
      },
    );

    const page = await provider.fetch({ url: "https://example.com/a" });

    expect(url).toBe("https://api.firecrawl.dev/v2/scrape");
    expect(headers).toMatchObject({
      Authorization: "Bearer fc-key",
    });
    expect(body).toMatchObject({
      url: "https://example.com/a",
      formats: ["markdown"],
      onlyMainContent: true,
    });
    expect(page).toMatchObject({
      providerId: "firecrawl",
      url: "https://example.com/a",
      title: "Page title",
      publishedAt: "2026-01-02T03:04:05Z",
    });
    expect(page.content).toContain("Body");
  });

  it("treats an empty markdown payload as empty_content", async () => {
    const provider = createDefaultFirecrawlFetchProvider(
      { apiKey: "fc-key" },
      async () =>
        Response.json({
          success: true,
          data: { markdown: "   " },
        }),
    );

    await expect(
      provider.fetch({ url: "https://example.com/a" }),
    ).rejects.toMatchObject({
      name: "WebFetchProviderError",
      providerId: "firecrawl",
      code: "empty_content",
    });
  });

  it("surfaces provider errors", async () => {
    const provider = createDefaultFirecrawlFetchProvider(
      { apiKey: "fc-key" },
      async () =>
        Response.json({
          success: false,
          error: "Blocked by site",
          code: "SITE_BLOCKED",
        }),
    );

    await expect(
      provider.fetch({ url: "https://example.com/a" }),
    ).rejects.toMatchObject({
      name: "WebFetchProviderError",
      providerId: "firecrawl",
      code: "SITE_BLOCKED",
      message: "Blocked by site",
    });
  });
});
