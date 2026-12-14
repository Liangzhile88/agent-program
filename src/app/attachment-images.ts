import { Buffer } from "node:buffer";

import { extractAttachmentImages } from "../core/runtime/index.js";
import { readResponseBytesWithLimit } from "../utils/http-body.js";

const MAX_INLINE_IMAGES = 4;
const MAX_INLINE_IMAGE_BYTES = 4 * 1024 * 1024;
const INLINE_IMAGE_TIMEOUT_MS = 15_000;

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface AttachmentImages {
  readonly images: string[];
  readonly attempted: number;
}

export interface LoadAttachmentImagesOptions {
  readonly fetchImpl?: FetchLike;
  readonly timeoutMs?: number;
  readonly maxImages?: number;
  readonly maxBytes?: number;
}

export async function loadAttachmentImages(
  prompt: string,
  options: LoadAttachmentImagesOptions = {},
): Promise<AttachmentImages> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? INLINE_IMAGE_TIMEOUT_MS;
  const maxImages = options.maxImages ?? MAX_INLINE_IMAGES;
  const maxBytes = options.maxBytes ?? MAX_INLINE_IMAGE_BYTES;
  const urls = extractAttachmentImages(prompt).slice(0, maxImages);
  const images = await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await fetchImpl(url, {
          redirect: "follow",
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) return null;
        const contentType =
          (response.headers.get("content-type") ?? "")
            .split(";")[0]
            ?.trim()
            .toLowerCase() ?? "";
        if (contentType.length > 0 && !contentType.startsWith("image/")) {
          await response.body?.cancel().catch(() => {});
          return null;
        }
        const bytes = await readResponseBytesWithLimit(response, maxBytes);
        if (bytes === null || bytes.byteLength === 0) {
          return null;
        }
        return `data:${contentType || "image/png"};base64,${Buffer.from(bytes).toString("base64")}`;
      } catch {
        return null;
      }
    }),
  );

  return {
    images: images.filter((image): image is string => image !== null),
    attempted: urls.length,
  };
}
