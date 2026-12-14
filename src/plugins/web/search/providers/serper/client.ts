import { WebSearchProviderError } from "../../../shared/errors.js";
import { postJson } from "../../../shared/http.js";
import type { SerperSearchConfig } from "./config.js";
import type {
  SerperSearchRequestBody,
  SerperSearchResponse,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

const TRANSIENT_400_RETRY_DELAY_MS = 300;

function abortError(signal?: AbortSignal): Error {
  return signal?.reason instanceof Error
    ? signal.reason
    : new Error("请求已取消。");
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(abortError(signal));
      return;
    }

    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = (): void => {
      cleanup();
      reject(abortError(signal));
    };
    const cleanup = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface SerperSearchClient {
  readonly search: (
    body: SerperSearchRequestBody,
    signal?: AbortSignal,
  ) => Promise<SerperSearchResponse>;
}

function isProviderQueryRejection(message: string): boolean {
  return /query pattern.*not allowed|free accounts?/iu.test(message);
}

function providerQueryRejected(
  error: WebSearchProviderError,
): WebSearchProviderError {
  return new WebSearchProviderError("serper", error.message, {
    status: error.status ?? 400,
    code: "provider_query_rejected",
    retryable: false,
    cause: error,
  });
}

export function createSerperSearchClient(
  config: SerperSearchConfig,
  fetchImpl?: FetchLike,
): SerperSearchClient {
  const send = (
    body: SerperSearchRequestBody,
    signal?: AbortSignal,
  ): Promise<SerperSearchResponse> =>
    postJson<SerperSearchResponse>({
      url: config.searchEndpoint,
      providerId: "serper",
      headers: { "X-API-KEY": config.apiKey },
      body,
      timeoutMs: config.timeoutMs,
      ...(signal === undefined ? {} : { signal }),
      ...(fetchImpl === undefined ? {} : { fetchImpl }),
    });

  return {
    search: async (body, signal) => {
      try {
        return await send(body, signal);
      } catch (error) {
        if (
          !(error instanceof WebSearchProviderError) ||
          error.status !== 400
        ) {
          throw error;
        }

        if (isProviderQueryRejection(error.message)) {
          throw providerQueryRejected(error);
        }

        await delay(TRANSIENT_400_RETRY_DELAY_MS, signal);

        try {
          return await send(body, signal);
        } catch (retryError) {
          if (
            retryError instanceof WebSearchProviderError &&
            retryError.status === 400 &&
            isProviderQueryRejection(retryError.message)
          ) {
            throw providerQueryRejected(retryError);
          }

          throw retryError;
        }
      }
    },
  };
}
