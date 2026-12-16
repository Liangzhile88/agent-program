import { createDuckDuckGoSearchClient } from "./client.js";
import {
  loadDuckDuckGoSearchConfig,
  type DuckDuckGoSearchConfigOptions,
} from "./config.js";
import {
  createDuckDuckGoSearchProvider,
  type DuckDuckGoSearchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultDuckDuckGoSearchProvider(
  options: DuckDuckGoSearchConfigOptions = {},
  fetchImpl?: FetchLike,
): DuckDuckGoSearchProvider {
  const config = loadDuckDuckGoSearchConfig(options);
  const client = createDuckDuckGoSearchClient(config, fetchImpl);
  return createDuckDuckGoSearchProvider(client, config.searchUrl);
}

export {
  createDuckDuckGoSearchProvider,
  type DuckDuckGoSearchProvider,
} from "./adapter.js";
export {
  loadDuckDuckGoSearchConfig,
  type DuckDuckGoSearchConfig,
  type DuckDuckGoSearchConfigOptions,
} from "./config.js";
export type { DuckDuckGoSearchClient } from "./client.js";
export type {
  DuckDuckGoSearchRequestBody,
  DuckDuckGoSearchResult,
} from "./types.js";
