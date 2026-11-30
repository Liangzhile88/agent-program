import { describe, expect, it } from "vitest";

import {
  createSerperImageProvider,
  createTavilyImageProvider,
  createWebImageSearchTool,
  type ImageSearchProvider,
  type WebImageSearchResult,
} from "../../../src/plugins/web/index.js";

describe("image search backends", () => {
  it("maps Serper image results", async () => {
    let url = "";
    const provider = createSerperImageProvider(
      { apiKey: "serper-key" },
      async (input) => {
        url = input;
        return Response.json({
          images: [
            {
              title: "baby",
              imageUrl: "https://images.example.com/baby.png",
              thumbnailUrl: "https://images.example.com/thumb.png",
              link: "https://example.com/baby",
            },
          ],
        });
      },
    );
    const results = await provider.search({ query: "baby", limit: 5 });

    expect(url).toBe("https://google.serper.dev/images");
    expect(results[0]?.imageUrl).toBe(
      "https://images.example.com/baby.png",
    );
  });

  it("maps Tavily image results", async () => {
    const provider = createTavilyImageProvider(
      { apiKey: "tvly-key" },
      async () =>
        Response.json({
          images: [
            {
              url: "https://images.example.com/tavily.jpg",
              description: "baby photo",
            },
          ],
        }),
    );
    const results = await provider.search({ query: "baby", limit: 5 });

    expect(results[0]?.providerId).toBe("tavily");
    expect(results[0]?.imageUrl).toBe(
      "https://images.example.com/tavily.jpg",
    );
  });

  it("falls back to the second image provider", async () => {
    const empty: ImageSearchProvider = {
      id: "empty",
      label: "Empty",
      search: async () => [],
    };
    const working: ImageSearchProvider = {
      id: "working",
      label: "Working",
      search: async () => [
        {
          providerId: "working",
          imageUrl: "https://images.example.com/result.png",
          thumbnailUrl: null,
          pageUrl: null,
          title: "result",
          width: null,
          height: null,
        },
      ],
    };
    const tool = createWebImageSearchTool([empty, working]);
    const result = (await tool.execute({
      query: "baby",
      limit: 5,
    })) as WebImageSearchResult;

    expect(result.ok).toBe(true);
    expect(result.images[0]?.providerId).toBe("working");
  });
});
