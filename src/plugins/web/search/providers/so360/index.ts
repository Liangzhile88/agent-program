import { createSo360SearchClient } from "./client.js";
import {
  loadSo360SearchConfig,
  type So360SearchConfigOptions,
} from "./config.js";
import {
  createSo360SearchProvider,
  type So360SearchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultSo360SearchProvider(
  options: So360SearchConfigOptions = {},
  fetchImpl?: FetchLike,
): So360SearchProvider {
  const config = loadSo360SearchConfig(options);
  const client = createSo360SearchClient(config, fetchImpl);
  return createSo360SearchProvider(client, config.searchUrl);
}

export {
  createSo360SearchProvider,
  type So360SearchProvider,
} from "./adapter.js";
export {
  loadSo360SearchConfig,
  type So360SearchConfig,
  type So360SearchConfigOptions,
} from "./config.js";
export type { So360SearchClient } from "./client.js";
export type {
  So360SearchRequestBody,
  So360SearchResult,
} from "./types.js";
