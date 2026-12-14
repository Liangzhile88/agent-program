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

  it("recognizes a direct image URL without an image extension", async () => {
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      fetchImpl: async () => imageResponse(456),
    });

    const result = (await tool.execute({
      url: "https://example.com/assets/0?ticket=abc",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.images).toEqual([
      {
        url: "https://example.com/assets/0?ticket=abc",
        sourceUrl: "https://example.com/assets/0?ticket=abc",
        alt: "",
        contentType: "image/png",
        bytes: 456,
        validation: "http",
      },
    ]);
  });

  it("accepts a Markdown attachment as the url", async () => {
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      fetchImpl: async () => imageResponse(321),
    });

    const result = (await tool.execute({
      url: "![附件 1](https://example.com/assets/0?ticket=abc)",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.images[0]?.url).toBe(
      "https://example.com/assets/0?ticket=abc",
    );
  });

  it("returns text content for a CSV attachment", async () => {
    const csv = "item,amount\n发票金额,1200\n清单合计,1300";
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      fetchImpl: async () =>
        new Response(csv, {
          headers: { "Content-Type": "text/csv; charset=utf-8" },
        }),
    });

    const result = (await tool.execute({
      url: "https://example.com/items.csv",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.images).toEqual([]);
    expect(result.text).toBe(csv);
  });

  it("sniffs text from an octet-stream attachment without an extension", async () => {
    const csv = "项目,金额\n合计,1300";
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      fetchImpl: async () =>
        new Response(csv, {
          headers: { "Content-Type": "application/octet-stream" },
        }),
    });

    const result = (await tool.execute({
      url: "https://example.com/assets/0?ticket=abc",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.text).toBe(csv);
  });

  it("does not decode binary attachments as text", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.7\n%âã\n1 0 obj");
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      fetchImpl: async () =>
        new Response(pdf, {
          headers: { "Content-Type": "application/octet-stream" },
        }),
    });

    const result = (await tool.execute({
      url: "https://example.com/assets/0?ticket=abc",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.text).toBeUndefined();
  });

  it("recognizes image bytes served as application/octet-stream", async () => {
    const pngHeader = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      fetchImpl: async () =>
        new Response(pngHeader, {
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Range": "bytes 0-11/999",
          },
        }),
    });

    const result = (await tool.execute({
      url: "https://example.com/assets/0?ticket=abc",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.images).toEqual([
      {
        url: "https://example.com/assets/0?ticket=abc",
        sourceUrl: "https://example.com/assets/0?ticket=abc",
        alt: "",
        contentType: "image/png",
        bytes: 999,
        validation: "http",
      },
    ]);
  });

  it("attaches OCR text to recognized images", async () => {
    const recognized: Uint8Array[] = [];
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      fetchImpl: async () => imageResponse(456),
      recognizeImageText: async (bytes) => {
        recognized.push(bytes);
        return "OSIRIS-REx 样本返回舱";
      },
    });

    const result = (await tool.execute({
      url: "https://example.com/assets/0?ticket=abc",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.images[0]?.ocrText).toBe("OSIRIS-REx 样本返回舱");
    expect(recognized).toHaveLength(1);
  });

  it("describes direct image observation before OCR", () => {
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
    });

    expect(tool.description).toContain("无需先调用本工具");
    expect(tool.description).toContain("提取图中文字");
  });

  it("skips OCR when a streamed image exceeds the byte limit", async () => {
    let recognized = 0;
    const tool = createWebAssetsTool({
      scope: createResearchScope(),
      maxOcrImageBytes: 5,
      recognizeImageText: async () => {
        recognized += 1;
        return "text";
      },
      fetchImpl: async (_url, init) => {
        if (init?.method === "HEAD") {
          return imageResponse(456);
        }
        return new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              controller.enqueue(new Uint8Array(3));
            },
          }),
          { headers: { "Content-Type": "image/png" } },
        );
      },
    });

    const result = (await tool.execute({
      url: "https://example.com/a.png",
    })) as WebAssetsResult;

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.images[0]?.ocrText).toBeUndefined();
    expect(recognized).toBe(0);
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
