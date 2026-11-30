import { postJson } from "../../../shared/http.js";
import type { TavilyFetchConfig } from "./config.js";
import type {
  TavilyExtractRequestBody,
  TavilyExtractResponse,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface TavilyFetchClient {
  readonly extract: (
    body: TavilyExtractRequestBody,
    signal?: AbortSignal,
  ) => Promise<TavilyExtractResponse>;
}

export function createTavilyFetchClient(
  config: TavilyFetchConfig,
  fetchImpl?: FetchLike,
): TavilyFetchClient {
  return {
    extract: (body, signal) =>
      postJson<TavilyExtractResponse>({
        url: config.extractEndpoint,
        providerId: "tavily",
        apiKey: config.apiKey,
        body,
        timeoutMs: config.timeoutMs,
        operation: "fetch",
        ...(signal === undefined ? {} : { signal }),
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
      }),
  };
}
