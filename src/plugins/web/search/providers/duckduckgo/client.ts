import { WebSearchProviderError } from "../../../shared/errors.js";
import type { DuckDuckGoSearchConfig } from "./config.js";
import type { DuckDuckGoSearchRequestBody } from "./types.js";
import { stripHtml } from "./html.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function combineSignals(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return externalSignal === undefined
    ? timeoutSignal
    : AbortSignal.any([externalSignal, timeoutSignal]);
}

function htmlExcerpt(html: string): string {
  return stripHtml(html).slice(0, 300);
}

export interface DuckDuckGoSearchClient {
  readonly search: (
    body: DuckDuckGoSearchRequestBody,
    signal?: AbortSignal,
  ) => Promise<string>;
}

export function createDuckDuckGoSearchClient(
  config: DuckDuckGoSearchConfig,
  fetchImpl?: FetchLike,
): DuckDuckGoSearchClient {
  const send = fetchImpl ?? fetch;

  return {
    search: async (body, signal) => {
      let response: Response;

      try {
        response = await send(config.searchUrl, {
          method: "POST",
          headers: {
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": USER_AGENT,
          },
          body: new URLSearchParams({ q: body.q }).toString(),
          signal: combineSignals(signal, config.timeoutMs),
        });
      } catch (error) {
        if (signal?.aborted === true) {
          throw error;
        }

        const timedOut =
          error instanceof Error &&
          (error.name === "AbortError" || error.name === "TimeoutError");
        throw new WebSearchProviderError(
          "duckduckgo",
          timedOut ? "搜索请求超时。" : "搜索请求失败。",
          { retryable: true, cause: error },
        );
      }

      if (response.status === 202) {
        throw new WebSearchProviderError(
          "duckduckgo",
          "DuckDuckGo 返回了人机校验页面。",
          { status: 202, code: "provider_challenge", retryable: true },
        );
      }

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        const excerpt = htmlExcerpt(text);
        const message =
          excerpt.length > 0
            ? `HTTP ${response.status}: ${excerpt}`
            : `HTTP ${response.status}`;
        throw new WebSearchProviderError("duckduckgo", message, {
          status: response.status,
          retryable:
            response.status === 408 ||
            response.status === 429 ||
            response.status >= 500,
        });
      }

      const html = await response.text();

      if (isChallengeHtml(html)) {
        throw new WebSearchProviderError(
          "duckduckgo",
          "DuckDuckGo 返回了人机校验或异常页面。",
          { status: response.status, code: "provider_challenge", retryable: true },
        );
      }

      return html;
    },
  };
}

function isChallengeHtml(html: string): boolean {
  return /anomaly-modal|anomaly_modal|challenge-form|bots use duckduckgo too|captcha|if this error persists/iu.test(
    html,
  );
}
