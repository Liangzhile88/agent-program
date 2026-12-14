import { postJson } from "../../../shared/http.js";
import type { FirecrawlSearchConfig } from "./config.js";
import type {
  FirecrawlSearchRequestBody,
  FirecrawlSearchResponse,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface FirecrawlSearchClient {
  readonly search: (
    body: FirecrawlSearchRequestBody,
    signal?: AbortSignal,
  ) => Promise<FirecrawlSearchResponse>;
}

export function createFirecrawlSearchClient(
  config: FirecrawlSearchConfig,
  fetchImpl?: FetchLike,
): FirecrawlSearchClient {
  return {
    search: (body, signal) =>
      postJson<FirecrawlSearchResponse>({
        url: config.searchEndpoint,
        providerId: "firecrawl",
        apiKey: config.apiKey,
        body,
        timeoutMs: config.timeoutMs,
        ...(signal === undefined ? {} : { signal }),
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
      }),
  };
}
