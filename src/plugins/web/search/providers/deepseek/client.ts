import { postJson } from "../../../shared/http.js";
import type { DeepSeekSearchConfig } from "./config.js";
import type {
  DeepSeekSearchRequestBody,
  DeepSeekSearchResponse,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface DeepSeekSearchClient {
  readonly search: (
    body: DeepSeekSearchRequestBody,
    signal?: AbortSignal,
  ) => Promise<DeepSeekSearchResponse>;
}

export function createDeepSeekSearchClient(
  config: DeepSeekSearchConfig,
  fetchImpl?: FetchLike,
): DeepSeekSearchClient {
  return {
    search: (body, signal) =>
      postJson<DeepSeekSearchResponse>({
        url: config.searchEndpoint,
        providerId: "deepseek",
        apiKey: config.apiKey,
        body,
        timeoutMs: config.timeoutMs,
        ...(signal === undefined ? {} : { signal }),
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
      }),
  };
}
