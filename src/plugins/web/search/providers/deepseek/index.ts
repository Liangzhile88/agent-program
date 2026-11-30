import { createDeepSeekSearchClient } from "./client.js";
import {
  loadDeepSeekSearchConfig,
  type DeepSeekSearchConfigOptions,
} from "./config.js";
import {
  createDeepSeekSearchProvider,
  type DeepSeekSearchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultDeepSeekSearchProvider(
  options: DeepSeekSearchConfigOptions = {},
  fetchImpl?: FetchLike,
): DeepSeekSearchProvider {
  const config = loadDeepSeekSearchConfig(options);
  const client = createDeepSeekSearchClient(config, fetchImpl);
  return createDeepSeekSearchProvider(client);
}

export {
  createDeepSeekSearchProvider,
  type DeepSeekSearchProvider,
} from "./adapter.js";
export {
  loadDeepSeekSearchConfig,
  type DeepSeekSearchConfig,
  type DeepSeekSearchConfigOptions,
} from "./config.js";
export type { DeepSeekSearchClient } from "./client.js";
export type {
  DeepSeekSearchRequestBody,
  DeepSeekSearchResponse,
  DeepSeekSearchResult,
} from "./types.js";
