import { postJson } from "../../../shared/http.js";
import type { FirecrawlFetchConfig } from "./config.js";
import type {
  FirecrawlScrapeRequestBody,
  FirecrawlScrapeResponse,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface FirecrawlFetchClient {
  readonly scrape: (
    body: FirecrawlScrapeRequestBody,
    signal?: AbortSignal,
  ) => Promise<FirecrawlScrapeResponse>;
}

export function createFirecrawlFetchClient(
  config: FirecrawlFetchConfig,
  fetchImpl?: FetchLike,
): FirecrawlFetchClient {
  return {
    scrape: (body, signal) =>
      postJson<FirecrawlScrapeResponse>({
        url: config.scrapeEndpoint,
        providerId: "firecrawl",
        apiKey: config.apiKey,
        body,
        timeoutMs: config.timeoutMs,
        operation: "fetch",
        ...(signal === undefined ? {} : { signal }),
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
      }),
  };
}
