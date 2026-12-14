import type { ImageAsset } from "./types.js";
import { detectImageExtension } from "./ocr.js";

const EXTENSION_CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
};

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface ValidateImageOptions {
  readonly fetchImpl: FetchLike;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
}

export async function validateImageUrl(
  url: string,
  sourceUrl: string,
  alt: string,
  options: ValidateImageOptions,
): Promise<ImageAsset | null> {
  const signal =
    options.signal === undefined
      ? AbortSignal.timeout(options.timeoutMs)
      : AbortSignal.any([
          options.signal,
          AbortSignal.timeout(options.timeoutMs),
        ]);
  let response: Response;

  try {
    response = await options.fetchImpl(url, {
      method: "HEAD",
      headers: {
        Accept: "image/*",
      },
      redirect: "follow",
      signal,
    });
  } catch {
    return null;
  }

  if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("image/")) {
    try {
      response = await options.fetchImpl(url, {
        method: "GET",
        headers: {
          Accept: "image/*",
          Range: "bytes=0-11",
        },
        redirect: "follow",
        signal,
      });
    } catch {
      return null;
    }
  }

  if (!response.ok) {
    return null;
  }

  let contentType =
    response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ??
    "";
  if (!contentType.startsWith("image/") && response.body !== null) {
    const body = new Uint8Array(await response.arrayBuffer());
    const extension = detectImageExtension(body);
    if (extension === null) {
      return null;
    }
    contentType = EXTENSION_CONTENT_TYPES[extension] ?? `image/${extension}`;
  }
  if (!contentType.startsWith("image/")) {
    return null;
  }

  const contentRange = response.headers.get("content-range");
  const match = /\/(\d+)$/u.exec(contentRange ?? "");
  const contentLength = Number(response.headers.get("content-length"));
  return {
    url,
    sourceUrl,
    alt,
    contentType,
    bytes:
      match?.[1] === undefined
        ? Number.isFinite(contentLength)
          ? contentLength
          : null
        : Number(match[1]),
    validation: "http",
  };
}
