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
  });
});
