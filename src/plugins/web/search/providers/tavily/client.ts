import { postJson } from "../../../shared/http.js";
import type { TavilySearchConfig } from "./config.js";
import type {
  TavilySearchRequestBody,
  TavilySearchResponse,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface TavilySearchClient {
  readonly search: (
    body: TavilySearchRequestBody,
    signal?: AbortSignal,
  ) => Promise<TavilySearchResponse>;
}

export function createTavilySearchClient(
  config: TavilySearchConfig,
  fetchImpl?: FetchLike,
): TavilySearchClient {
  return {
    search: (body, signal) =>
      postJson<TavilySearchResponse>({
        url: config.searchEndpoint,
        providerId: "tavily",
        apiKey: config.apiKey,
        body,
        timeoutMs: config.timeoutMs,
        ...(signal === undefined ? {} : { signal }),
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
      }),
  };
}
