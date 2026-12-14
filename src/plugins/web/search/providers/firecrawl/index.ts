import { createFirecrawlSearchClient } from "./client.js";
import {
  loadFirecrawlSearchConfig,
  type FirecrawlSearchConfigOptions,
} from "./config.js";
import {
  createFirecrawlSearchProvider,
  type FirecrawlSearchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultFirecrawlSearchProvider(
  options: FirecrawlSearchConfigOptions = {},
  fetchImpl?: FetchLike,
): FirecrawlSearchProvider {
  const config = loadFirecrawlSearchConfig(options);
  const client = createFirecrawlSearchClient(config, fetchImpl);
  return createFirecrawlSearchProvider(client);
}

export {
  createFirecrawlSearchProvider,
  type FirecrawlSearchProvider,
} from "./adapter.js";
export {
  loadFirecrawlSearchConfig,
  type FirecrawlSearchConfig,
  type FirecrawlSearchConfigOptions,
} from "./config.js";
export type { FirecrawlSearchClient } from "./client.js";
export type {
  FirecrawlSearchData,
  FirecrawlSearchMetadata,
  FirecrawlSearchNewsResult,
  FirecrawlSearchRequestBody,
  FirecrawlSearchResponse,
  FirecrawlSearchSource,
  FirecrawlSearchWebResult,
} from "./types.js";
