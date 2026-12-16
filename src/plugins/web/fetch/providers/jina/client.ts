import { WebFetchProviderError } from "../../../shared/errors.js";
import type { JinaFetchConfig } from "./config.js";
import type { JinaFetchResponse } from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

function combineSignals(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return externalSignal === undefined
    ? timeoutSignal
    : AbortSignal.any([externalSignal, timeoutSignal]);
}

function headerValue(
  headers: Headers,
  name: string,
): string | undefined {
  const value = headers.get(name)?.trim();
  return value === undefined || value.length === 0 ? undefined : value;
}

function errorExcerpt(text: string): string {
  return text.replace(/\s+/gu, " ").trim().slice(0, 300);
}

export interface JinaFetchClient {
  readonly fetch: (
    url: string,
    signal?: AbortSignal,
  ) => Promise<JinaFetchResponse>;
}

export function createJinaFetchClient(
  config: JinaFetchConfig,
  fetchImpl?: FetchLike,
): JinaFetchClient {
  const send = fetchImpl ?? fetch;

  return {
    fetch: async (url, signal) => {
      const endpoint = `${config.baseUrl}/${url}`;
      let response: Response;

      try {
        response = await send(endpoint, {
          method: "GET",
          headers: {
            Accept: "text/markdown, text/plain;q=0.9, */*;q=0.8",
            "X-Return-Format": "markdown",
            "User-Agent":
              "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            ...(config.apiKey === undefined
              ? {}
              : { Authorization: `Bearer ${config.apiKey}` }),
          },
          signal: combineSignals(signal, config.timeoutMs),
        });
      } catch (error) {
        if (signal?.aborted === true) {
          throw error;
        }

        const timedOut =
          error instanceof Error &&
          (error.name === "AbortError" || error.name === "TimeoutError");
        throw new WebFetchProviderError(
          "jina",
          timedOut ? "网页抓取请求超时。" : "网页抓取请求失败。",
          { retryable: true, cause: error },
        );
      }

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        const excerpt = errorExcerpt(text);
        const message =
          excerpt.length > 0
            ? `HTTP ${response.status}: ${excerpt}`
            : `HTTP ${response.status}`;
        throw new WebFetchProviderError("jina", message, {
          status: response.status,
          retryable:
            response.status === 408 ||
            response.status === 429 ||
            response.status >= 500,
          ...(response.status === 401 || response.status === 403
            ? { code: "unauthorized" }
            : {}),
        });
      }

      const content = await response.text();

      if (content.trim().length === 0) {
        throw new WebFetchProviderError(
          "jina",
          "Jina Reader 没有返回可用正文。",
          { status: response.status, code: "empty_content" },
        );
      }

      const title = headerValue(response.headers, "x-title");
      const finalUrl = headerValue(response.headers, "x-url");
      const publishedAt = headerValue(response.headers, "x-published-time");

      return {
        content,
        ...(title === undefined ? {} : { title }),
        ...(finalUrl === undefined ? {} : { url: finalUrl }),
        publishedAt: publishedAt ?? null,
      };
    },
  };
}
