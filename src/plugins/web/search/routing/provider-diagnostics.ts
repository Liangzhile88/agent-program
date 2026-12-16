import { WebProviderError } from "../../shared/errors.js";
import {
  diagnosticError,
  emitWebDiagnostic,
  type WebDiagnosticHandler,
} from "../../shared/diagnostics.js";
import type {
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../types.js";

export function withSearchProviderDiagnostics(
  provider: SearchProvider,
  onDiagnostic?: WebDiagnosticHandler,
): SearchProvider {
  if (onDiagnostic === undefined) {
    return provider;
  }

  return {
    id: provider.id,
    label: provider.label,
    capabilities: provider.capabilities,
    search: async (
      request: SearchRequest,
      signal?: AbortSignal,
    ): Promise<SearchResponse> => {
      const startedAt = performance.now();

      try {
        const response = await provider.search(request, signal);

        emitWebDiagnostic(onDiagnostic, {
          type: "web-search-attempt",
          providerId: response.providerId || provider.id,
          attempt: 1,
          fallback: false,
          outcome: response.results.length > 0 ? "success" : "empty",
          selected: true,
          durationMs: Math.round(performance.now() - startedAt),
          resultCount: response.results.length,
          degraded: false,
          droppedFilters: [],
          limitClamped: false,
        });

        return response;
      } catch (error) {
        emitWebDiagnostic(onDiagnostic, {
          type: "web-search-attempt",
          providerId:
            error instanceof WebProviderError
              ? error.providerId || provider.id
              : provider.id,
          attempt: 1,
          fallback: false,
          outcome: "error",
          selected: false,
          durationMs: Math.round(performance.now() - startedAt),
          degraded: false,
          droppedFilters: [],
          limitClamped: false,
          ...diagnosticError(error),
        });

        throw error;
      }
    },
  };
}
