import { createDeepSeekFetchClient } from "./client.js";
import {
  loadDeepSeekFetchConfig,
  type DeepSeekFetchConfigOptions,
} from "./config.js";
import {
  createDeepSeekFetchProvider,
  type DeepSeekFetchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultDeepSeekFetchProvider(
  options: DeepSeekFetchConfigOptions = {},
  fetchImpl?: FetchLike,
): DeepSeekFetchProvider {
  const config = loadDeepSeekFetchConfig(options);
  const client = createDeepSeekFetchClient(config, fetchImpl);
  return createDeepSeekFetchProvider(client);
}

export {
  createDeepSeekFetchProvider,
  type DeepSeekFetchProvider,
} from "./adapter.js";
export {
  loadDeepSeekFetchConfig,
  type DeepSeekFetchConfig,
  type DeepSeekFetchConfigOptions,
} from "./config.js";
export type { DeepSeekFetchClient } from "./client.js";
export type {
  DeepSeekFetchRequestBody,
  DeepSeekFetchResponse,
} from "./types.js";
