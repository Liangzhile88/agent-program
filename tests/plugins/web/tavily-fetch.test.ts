import { describe, expect, it } from "vitest";

import {
  createDefaultTavilyFetchProvider,
} from "../../../src/plugins/web/index.js";

describe("Tavily fetch", () => {
  it("uses Extract API and maps raw_content", async () => {
    let url = "";
    let body: unknown;
    const provider = createDefaultTavilyFetchProvider(
      { apiKey: "tvly-key", extractDepth: "basic" },
      async (input, init) => {
        url = input;
        body = JSON.parse(String(init?.body));
        return Response.json({
          results: [
            {
              url: "https://example.com/a",
              raw_content: "# Title\nContent",
              published_date: "2026-01-01T00:00:00Z",
            },
          ],
          failed_results: [],
        });
      },
    );

    const page = await provider.fetch({ url: "https://example.com/a" });

    expect(url).toBe("https://api.tavily.com/extract");
    expect(body).toMatchObject({
      urls: ["https://example.com/a"],
      format: "markdown",
      extract_depth: "basic",
    });
    expect(page.content).toContain("Content");
    expect(page.providerId).toBe("tavily");
    expect(page.title).toBe("Title");
    expect(page.publishedAt).toBe("2026-01-01T00:00:00Z");
  });

  it("escalates to advanced extraction when basic returns no content", async () => {
    const bodies: unknown[] = [];
    let calls = 0;
    const provider = createDefaultTavilyFetchProvider(
      { apiKey: "tvly-key", extractDepth: "basic" },
      async (_input, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        calls += 1;

        if (calls === 1) {
          return Response.json({ results: [], failed_results: [] });
        }

        return Response.json({
          results: [
            {
              url: "https://example.com/a",
              raw_content: "# Advanced\nContent",
            },
          ],
          failed_results: [],
        });
      },
    );

    const page = await provider.fetch({ url: "https://example.com/a" });

    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatchObject({ extract_depth: "basic" });
    expect(bodies[1]).toMatchObject({ extract_depth: "advanced" });
    expect(page.content).toContain("Advanced");
  });
});
