import { createTavilySearchClient } from "./client.js";
import {
  loadTavilySearchConfig,
  type TavilySearchConfigOptions,
} from "./config.js";
import {
  createTavilySearchProvider,
  type TavilySearchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultTavilySearchProvider(
  options: TavilySearchConfigOptions = {},
  fetchImpl?: FetchLike,
): TavilySearchProvider {
  const config = loadTavilySearchConfig(options);
  const client = createTavilySearchClient(config, fetchImpl);
  return createTavilySearchProvider(client, config.searchDepth);
}

export {
  createTavilySearchProvider,
  type TavilySearchProvider,
} from "./adapter.js";
export {
  loadTavilySearchConfig,
  type TavilySearchConfig,
  type TavilySearchConfigOptions,
  type TavilySearchDepth,
} from "./config.js";
export type { TavilySearchClient } from "./client.js";
export type {
  TavilySearchRequestBody,
  TavilySearchResponse,
  TavilySearchResult,
} from "./types.js";
