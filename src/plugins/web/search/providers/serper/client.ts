import { postJson } from "../../../shared/http.js";
import type { SerperSearchConfig } from "./config.js";
import type {
  SerperSearchRequestBody,
  SerperSearchResponse,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface SerperSearchClient {
  readonly search: (
    body: SerperSearchRequestBody,
    signal?: AbortSignal,
  ) => Promise<SerperSearchResponse>;
}

export function createSerperSearchClient(
  config: SerperSearchConfig,
  fetchImpl?: FetchLike,
): SerperSearchClient {
  return {
    search: (body, signal) =>
      postJson<SerperSearchResponse>({
        url: config.searchEndpoint,
        providerId: "serper",
        headers: { "X-API-KEY": config.apiKey },
        body,
        timeoutMs: config.timeoutMs,
        ...(signal === undefined ? {} : { signal }),
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
      }),
  };
}
