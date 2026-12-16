import { WebFetchProviderError } from "../../../shared/errors.js";
import type { DirectFetchConfig } from "./config.js";
import type { DirectFetchResponse } from "./types.js";
import { safeFetchUrl } from "./url.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const SUPPORTED_MEDIA_TYPES = new Set([
  "application/xhtml+xml",
  "application/json",
  "application/ld+json",
  "application/xml",
  "application/rss+xml",
  "application/atom+xml",
  "text/markdown",
  "text/x-markdown",
]);

function combineSignals(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return externalSignal === undefined
    ? timeoutSignal
    : AbortSignal.any([externalSignal, timeoutSignal]);
}

function isSupportedMediaType(mediaType: string): boolean {
  return (
    mediaType.length === 0 ||
    mediaType.startsWith("text/") ||
    SUPPORTED_MEDIA_TYPES.has(mediaType)
  );
}

function charsetFromContentType(contentType: string): string | undefined {
  const match = /charset\s*=\s*["']?([^;\s"']+)/iu.exec(contentType);
  return match?.[1];
}

function charsetFromMeta(bytes: Uint8Array): string | undefined {
  const head = Buffer.from(bytes.subarray(0, 4096)).toString("latin1");
  const direct = /<meta\b[^>]*charset\s*=\s*["']?\s*([a-z0-9._-]+)/iu.exec(head);
  if (direct?.[1] !== undefined) {
    return direct[1];
  }

  const httpEquiv = /<meta\b[^>]*content\s*=\s*["'][^"']*charset=([a-z0-9._-]+)/iu.exec(head);
  if (httpEquiv?.[1] !== undefined) {
    return httpEquiv[1];
  }

  const xmlDecl = /<\?xml\b[^>]*encoding\s*=\s*["']([a-z0-9._-]+)["']/iu.exec(head);
  return xmlDecl?.[1];
}

function decodeBytes(bytes: Uint8Array, charset: string | undefined): string {
  const label = charset?.trim() || "utf-8";

  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function sniffMediaType(bytes: Uint8Array): string {
  const head = Buffer.from(bytes.subarray(0, 512)).toString("utf8").trimStart();
  return head.startsWith("<") ? "text/html" : "text/plain";
}

async function readLimitedBytes(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array> {
  const contentLength = Number(response.headers.get("content-length"));

  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new WebFetchProviderError(
      "direct",
      "页面响应超过大小上限。",
      { status: response.status, code: "response_too_large" },
    );
  }

  if (response.body === null) {
    const bytes = new Uint8Array(await response.arrayBuffer());

    if (bytes.byteLength > maxBytes) {
      throw new WebFetchProviderError(
        "direct",
        "页面响应超过大小上限。",
        { status: response.status, code: "response_too_large" },
      );
    }

    return bytes;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    if (total + value.byteLength > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new WebFetchProviderError(
        "direct",
        "页面响应超过大小上限。",
        { status: response.status, code: "response_too_large" },
      );
    }

    chunks.push(value);
    total += value.byteLength;
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return bytes;
}

export interface DirectFetchClient {
  readonly fetch: (
    url: string,
    signal?: AbortSignal,
  ) => Promise<DirectFetchResponse>;
}

export function createDirectFetchClient(
  config: DirectFetchConfig,
  fetchImpl?: FetchLike,
): DirectFetchClient {
  const send = fetchImpl ?? fetch;

  return {
    fetch: async (url, signal) => {
      const requestSignal = combineSignals(signal, config.timeoutMs);
      let current = new URL(url);

      for (let redirects = 0; ; ) {
        let response: Response;

        try {
          response = await send(current.href, {
            method: "GET",
            headers: {
              Accept:
                "text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8",
              "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
              "User-Agent": USER_AGENT,
            },
            redirect: "manual",
            signal: requestSignal,
          });
        } catch (error) {
          if (signal?.aborted === true) {
            throw error;
          }

          const timedOut =
            error instanceof Error &&
            (error.name === "AbortError" || error.name === "TimeoutError");
          throw new WebFetchProviderError(
            "direct",
            timedOut ? "网页抓取请求超时。" : "网页抓取请求失败。",
            { retryable: true, cause: error },
          );
        }

        if (REDIRECT_STATUSES.has(response.status)) {
          const location = response.headers.get("location");
          void response.body?.cancel().catch(() => undefined);

          if (location === null || location.trim().length === 0) {
            throw new WebFetchProviderError(
              "direct",
              "重定向响应缺少 Location。",
              { status: response.status, code: "invalid_redirect" },
            );
          }

          if (redirects >= config.maxRedirects) {
            throw new WebFetchProviderError(
              "direct",
              "页面重定向次数过多。",
              { status: response.status, code: "too_many_redirects" },
            );
          }

          const resolved = safeFetchUrl(location, current.href);

          if (!resolved.ok) {
            throw new WebFetchProviderError(
              "direct",
              `重定向目标不安全：${resolved.reason}`,
              { status: response.status, code: "invalid_redirect" },
            );
          }

          current = resolved.url;
          redirects += 1;
          continue;
        }

        if (!response.ok) {
          void response.body?.cancel().catch(() => undefined);
          throw new WebFetchProviderError(
            "direct",
            `HTTP ${response.status}`,
            {
              status: response.status,
              retryable:
                response.status === 408 ||
                response.status === 429 ||
                response.status >= 500,
            },
          );
        }

        const contentTypeHeader = response.headers.get("content-type") ?? "";
        const explicitMediaType = contentTypeHeader
          .split(";")[0]
          ?.trim()
          .toLowerCase() ?? "";

        if (!isSupportedMediaType(explicitMediaType)) {
          void response.body?.cancel().catch(() => undefined);
          throw new WebFetchProviderError(
            "direct",
            `不支持的内容类型：${explicitMediaType}`,
            {
              status: response.status,
              code: "unsupported_content",
            },
          );
        }

        const bytes = await readLimitedBytes(response, config.maxBytes);
        const contentType =
          explicitMediaType.length > 0
            ? explicitMediaType
            : sniffMediaType(bytes);
        const charset =
          charsetFromContentType(contentTypeHeader) ??
          (contentType === "text/html" ||
          contentType === "application/xhtml+xml" ||
          contentType.includes("xml")
            ? charsetFromMeta(bytes)
            : undefined);
        const text = decodeBytes(bytes, charset);

        return {
          finalUrl: current.href,
          status: response.status,
          contentType,
          text,
        };
      }
    },
  };
}
