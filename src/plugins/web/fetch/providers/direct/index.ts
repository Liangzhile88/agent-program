import { createDirectFetchClient } from "./client.js";
import {
  loadDirectFetchConfig,
  type DirectFetchConfigOptions,
} from "./config.js";
import {
  createDirectFetchProvider,
  type DirectFetchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultDirectFetchProvider(
  options: DirectFetchConfigOptions = {},
  fetchImpl?: FetchLike,
): DirectFetchProvider {
  const config = loadDirectFetchConfig(options);
  const client = createDirectFetchClient(config, fetchImpl);
  return createDirectFetchProvider(client);
}

export {
  createDirectFetchProvider,
  type DirectFetchProvider,
} from "./adapter.js";
export {
  loadDirectFetchConfig,
  type DirectFetchConfig,
  type DirectFetchConfigOptions,
} from "./config.js";
export type { DirectFetchClient } from "./client.js";
export type { DirectFetchResponse } from "./types.js";
