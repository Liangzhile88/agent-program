import { describe, expect, it } from "vitest";

import { loadAttachmentImages } from "../../src/app/attachment-images.js";

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const PROMPT = "看图回答：![附件 1](https://example.com/a.png)";

describe("loadAttachmentImages", () => {
  it("loads image attachments as data URLs", async () => {
    const result = await loadAttachmentImages(PROMPT, {
      fetchImpl: async () =>
        new Response(PNG_BYTES, {
          headers: { "Content-Type": "image/png" },
        }),
    });

    expect(result.attempted).toBe(1);
    expect(result.images).toHaveLength(1);
    expect(result.images[0]).toMatch(/^data:image\/png;base64,/u);
  });

  it("skips images whose content-length exceeds the byte limit", async () => {
    let canceled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(PNG_BYTES);
      },
      cancel() {
        canceled = true;
      },
    });
    const result = await loadAttachmentImages(PROMPT, {
      maxBytes: 4,
      fetchImpl: async () =>
        new Response(stream, {
          headers: {
            "Content-Type": "image/png",
            "Content-Length": "1000",
          },
        }),
    });

    expect(result.images).toEqual([]);
    expect(canceled).toBe(true);
  });

  it("stops reading a streamed image once it exceeds the byte limit", async () => {
    let canceled = false;
    let chunks = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunks += 1;
        controller.enqueue(new Uint8Array(3));
        if (chunks >= 100) {
          controller.close();
        }
      },
      cancel() {
        canceled = true;
      },
    });
    const result = await loadAttachmentImages(PROMPT, {
      maxBytes: 5,
      fetchImpl: async () =>
        new Response(stream, {
          headers: { "Content-Type": "image/png" },
        }),
    });

    expect(result.images).toEqual([]);
    expect(canceled).toBe(true);
    expect(chunks).toBeLessThan(20);
  });

  it("drops image downloads that time out", async () => {
    const result = await loadAttachmentImages(PROMPT, {
      timeoutMs: 10,
      fetchImpl: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (signal?.aborted === true) {
            reject(signal.reason);
            return;
          }
          signal?.addEventListener(
            "abort",
            () => reject(signal.reason),
            { once: true },
          );
        }),
    });

    expect(result).toEqual({ images: [], attempted: 1 });
  });
});
