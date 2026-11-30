import type { ImageAsset } from "./types.js";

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
          Range: "bytes=0-0",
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

  const contentType =
    response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ??
    "";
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
