import { WebSearchProviderError } from "../../../shared/errors.js";
import type { So360SearchConfig } from "./config.js";
import { stripHtml } from "./html.js";
import type { So360SearchRequestBody } from "./types.js";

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

function isChallengeHtml(html: string, responseUrl: string): boolean {
  if (/captcha|verify|wappass/iu.test(responseUrl)) {
    return true;
  }

  return /wappass|captcha\.so|verify\.so|安全验证中心|请输入验证码/iu.test(html);
}

export interface So360SearchClient {
  readonly search: (
    body: So360SearchRequestBody,
    signal?: AbortSignal,
  ) => Promise<string>;
}

export function createSo360SearchClient(
  config: So360SearchConfig,
  fetchImpl?: FetchLike,
): So360SearchClient {
  const send = fetchImpl ?? fetch;

  return {
    search: async (body, signal) => {
      const url = new URL(config.searchUrl);
      url.searchParams.set("q", body.q);
      let response: Response;

      try {
        response = await send(url.href, {
          method: "GET",
          headers: {
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "User-Agent": USER_AGENT,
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
        throw new WebSearchProviderError(
          "360",
          timedOut ? "搜索请求超时。" : "搜索请求失败。",
          { retryable: true, cause: error },
        );
      }

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        const excerpt = stripHtml(text).slice(0, 300);
        const message =
          excerpt.length > 0
            ? `HTTP ${response.status}: ${excerpt}`
            : `HTTP ${response.status}`;
        throw new WebSearchProviderError("360", message, {
          status: response.status,
          retryable:
            response.status === 408 ||
            response.status === 429 ||
            response.status >= 500,
        });
      }

      const html = await response.text();

      if (isChallengeHtml(html, response.url)) {
        throw new WebSearchProviderError(
          "360",
          "360 搜索返回了人机校验或异常页面。",
          {
            status: response.status,
            code: "provider_challenge",
            retryable: true,
          },
        );
      }

      return html;
    },
  };
}
