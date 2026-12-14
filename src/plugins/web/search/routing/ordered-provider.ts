import {
  WebProviderError,
  WebSearchInputError,
  WebSearchProviderError,
} from "../../shared/errors.js";
import {
  ProviderFailoverState,
  type FailoverStateOptions,
} from "../../shared/failover.js";
import type {
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../types.js";
import {
  combinedSearchCapabilities,
  supportsSearchRequest,
} from "./support.js";

export interface OrderedSearchProviderOptions extends FailoverStateOptions {
  readonly providers: readonly SearchProvider[];
  readonly maxProvidersPerCall?: number;
}

export interface OrderedSearchProvider extends SearchProvider {
  readonly id: "ordered";
}

function shouldFailover(error: WebProviderError): boolean {
  return error.status !== 400 || error.code === "provider_query_rejected";
}

export function createOrderedSearchProvider(
  options: OrderedSearchProviderOptions,
): OrderedSearchProvider {
  if (options.providers.length === 0) {
    throw new Error("ordered web-search 至少需要一个可用 Provider。");
  }

  const capabilities = combinedSearchCapabilities(options.providers);
  const health = new ProviderFailoverState(options);
  const maxProviders = Math.max(
    1,
    Math.min(
      options.maxProvidersPerCall ?? 2,
      options.providers.length,
    ),
  );

  return {
    id: "ordered",
    label: "Ordered Search",
    capabilities,
    search: async (
      request: SearchRequest,
      signal?: AbortSignal,
    ): Promise<SearchResponse> => {
      const eligible = options.providers.filter((provider) =>
        supportsSearchRequest(provider, request),
      );

      if (eligible.length === 0) {
        throw new WebSearchProviderError(
          "ordered",
          "没有满足当前能力和参数要求的搜索 Provider。",
        );
      }

      const usable = eligible.filter(
        (provider) => !health.isUnavailable(provider.id),
      );

      if (usable.length === 0) {
        throw new WebSearchProviderError(
          "ordered",
          "所有搜索 Provider 均因鉴权失败不可用。",
        );
      }

      const ready = usable.filter((provider) =>
        health.isReady(provider.id),
      );
      const candidates = (ready.length > 0 ? ready : usable).slice(
        0,
        maxProviders,
      );
      let lastEmpty: SearchResponse | null = null;
      let lastError: unknown;

      for (const provider of candidates) {
        try {
          const response = await provider.search(request, signal);

          health.recordSuccess(provider.id);

          if (response.results.length > 0) {
            return response;
          }

          lastEmpty = response;
        } catch (error) {
          if (signal?.aborted === true) {
            throw error;
          }

          if (error instanceof WebSearchInputError) {
            throw error;
          }

          if (error instanceof WebProviderError) {
            health.recordFailure(provider.id, error);

            if (!shouldFailover(error)) {
              throw error;
            }
          }

          lastError = error;
        }
      }

      if (lastEmpty !== null) {
        return lastEmpty;
      }

      if (lastError !== undefined) {
        throw lastError;
      }

      throw new WebSearchProviderError(
        "ordered",
        "所有搜索 Provider 均未返回结果。",
      );
    },
  };
}