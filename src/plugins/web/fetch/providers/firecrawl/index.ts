import { createFirecrawlFetchClient } from "./client.js";
import {
  loadFirecrawlFetchConfig,
  type FirecrawlFetchConfigOptions,
} from "./config.js";
import {
  createFirecrawlFetchProvider,
  type FirecrawlFetchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultFirecrawlFetchProvider(
  options: FirecrawlFetchConfigOptions = {},
  fetchImpl?: FetchLike,
): FirecrawlFetchProvider {
  const config = loadFirecrawlFetchConfig(options);
  const client = createFirecrawlFetchClient(config, fetchImpl);
  return createFirecrawlFetchProvider(client);
}

export {
  createFirecrawlFetchProvider,
  type FirecrawlFetchProvider,
} from "./adapter.js";
export {
  loadFirecrawlFetchConfig,
  type FirecrawlFetchConfig,
  type FirecrawlFetchConfigOptions,
} from "./config.js";
export type { FirecrawlFetchClient } from "./client.js";
export type {
  FirecrawlScrapeData,
  FirecrawlScrapeMetadata,
  FirecrawlScrapeRequestBody,
  FirecrawlScrapeResponse,
} from "./types.js";
