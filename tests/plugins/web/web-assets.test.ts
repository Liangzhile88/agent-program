import { describe, expect, it } from "vitest";

import { createResearchScope } from "../../../src/core/scope/index.js";
import {
  createWebAssetsTool,
  type WebAssetsResult,
} from "../../../src/plugins/web/index.js";

function imageResponse(bytes = 123): Response {
  return new Response(new Uint8Array([0]), {
    headers: {
      "Content-Type": "image/png",
      "Content-Range": `bytes 0-0/${bytes}`,
    },
  });
}

describe("web-assets", () => {
  it("extracts and validates image URLs from a page", async () => {
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      fetchImpl: async (url) => {
        if (url === "https://example.com/page") {
          return new Response(
            `<img src="/images/a.png"><meta property="og:image" content="https://cdn.example.com/b.webp">`,
            { headers: { "Content-Type": "text/html" } },
          );
        }
        return imageResponse();
      },
    });

    const result = (await tool.execute({
      url: "https://example.com/page",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.images.map((image) => image.url)).toEqual([
      "https://example.com/images/a.png",
      "https://cdn.example.com/b.webp",
    ]);
  });

  it("lists verified images from a GitHub repository", async () => {
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      fetchImpl: async (url) => {
        if (url.includes("/repos/owner/repo/git/trees/")) {
          return Response.json({
            tree: [
              { path: "assets/a.png", type: "blob" },
              { path: "README.md", type: "blob" },
            ],
          });
        }
        if (url.includes("/repos/owner/repo")) {
          return Response.json({ default_branch: "main" });
        }
        return new Response("", {
          headers: { "Content-Type": "text/plain" },
        });
      },
    });

    const result = (await tool.execute({
      url: "https://github.com/owner/repo",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.images[0]).toMatchObject({
      url: "https://raw.githubusercontent.com/owner/repo/main/assets/a.png",
      contentType: "image/png",
      bytes: null,
      validation: "github-tree",
    });
  });
});
