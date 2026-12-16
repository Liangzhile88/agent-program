import { createJinaFetchClient } from "./client.js";
import {
  loadJinaFetchConfig,
  type JinaFetchConfigOptions,
} from "./config.js";
import {
  createJinaFetchProvider,
  type JinaFetchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultJinaFetchProvider(
  options: JinaFetchConfigOptions = {},
  fetchImpl?: FetchLike,
): JinaFetchProvider {
  const config = loadJinaFetchConfig(options);
  const client = createJinaFetchClient(config, fetchImpl);
  return createJinaFetchProvider(client);
}

export {
  createJinaFetchProvider,
  type JinaFetchProvider,
} from "./adapter.js";
export {
  loadJinaFetchConfig,
  type JinaFetchConfig,
  type JinaFetchConfigOptions,
} from "./config.js";
export type { JinaFetchClient } from "./client.js";
export type { JinaFetchResponse } from "./types.js";
