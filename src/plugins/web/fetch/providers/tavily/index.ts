import { createTavilyFetchClient } from "./client.js";
import {
  loadTavilyFetchConfig,
  type TavilyFetchConfigOptions,
} from "./config.js";
import {
  createTavilyFetchProvider,
  type TavilyFetchProvider,
} from "./adapter.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function createDefaultTavilyFetchProvider(
  options: TavilyFetchConfigOptions = {},
  fetchImpl?: FetchLike,
): TavilyFetchProvider {
  const config = loadTavilyFetchConfig(options);
  const client = createTavilyFetchClient(config, fetchImpl);
  return createTavilyFetchProvider(client, config.extractDepth);
}

export {
  createTavilyFetchProvider,
  type TavilyFetchProvider,
} from "./adapter.js";
export {
  loadTavilyFetchConfig,
  type TavilyExtractDepth,
  type TavilyFetchConfig,
  type TavilyFetchConfigOptions,
} from "./config.js";
export type { TavilyFetchClient } from "./client.js";
export type {
  TavilyExtractFailedResult,
  TavilyExtractRequestBody,
  TavilyExtractResponse,
  TavilyExtractResult,
} from "./types.js";
