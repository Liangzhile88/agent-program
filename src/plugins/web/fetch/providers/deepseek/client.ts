import { postJson } from "../../../shared/http.js";
import type { DeepSeekFetchConfig } from "./config.js";
import type {
  DeepSeekFetchRequestBody,
  DeepSeekFetchResponse,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface DeepSeekFetchClient {
  readonly fetch: (
    body: DeepSeekFetchRequestBody,
    signal?: AbortSignal,
  ) => Promise<DeepSeekFetchResponse>;
}

export function createDeepSeekFetchClient(
  config: DeepSeekFetchConfig,
  fetchImpl?: FetchLike,
): DeepSeekFetchClient {
  return {
    fetch: (body, signal) =>
      postJson<DeepSeekFetchResponse>({
        url: config.fetchEndpoint,
        providerId: "deepseek",
        apiKey: config.apiKey,
        body,
        timeoutMs: config.timeoutMs,
        operation: "fetch",
        ...(signal === undefined ? {} : { signal }),
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
      }),
  };
}
