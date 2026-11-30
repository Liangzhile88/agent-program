import { createSerperSearchClient } from "./client.js";
import {
  loadSerperSearchConfig,
  type SerperSearchConfigOptions,
} from "./config.js";
import {
  createSerperSearchProvider,
  type SerperSearchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultSerperSearchProvider(
  options: SerperSearchConfigOptions = {},
  fetchImpl?: FetchLike,
): SerperSearchProvider {
  const config = loadSerperSearchConfig(options);
  const client = createSerperSearchClient(config, fetchImpl);
  return createSerperSearchProvider(client, {
    country: config.country,
    language: config.language,
  });
}

export {
  createSerperSearchProvider,
  type SerperSearchProvider,
} from "./adapter.js";
export {
  loadSerperSearchConfig,
  type SerperSearchConfig,
  type SerperSearchConfigOptions,
} from "./config.js";
export type { SerperSearchClient } from "./client.js";
export type {
  SerperOrganicResult,
  SerperSearchRequestBody,
  SerperSearchResponse,
} from "./types.js";
