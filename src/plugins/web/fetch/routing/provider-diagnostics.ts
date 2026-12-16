import { WebProviderError } from "../../shared/errors.js";
import {
  diagnosticError,
  emitWebDiagnostic,
  type WebDiagnosticHandler,
} from "../../shared/diagnostics.js";
import type {
  FetchProvider,
  FetchRequest,
  FetchedPage,
} from "../types.js";
import { assessFetchedPageQuality } from "./quality.js";

export function withFetchProviderDiagnostics(
  provider: FetchProvider,
  onDiagnostic?: WebDiagnosticHandler,
): FetchProvider {
  if (onDiagnostic === undefined) {
    return provider;
  }

  return {
    id: provider.id,
    label: provider.label,
    capabilities: provider.capabilities,
    fetch: async (
      request: FetchRequest,
      signal?: AbortSignal,
    ): Promise<FetchedPage> => {
      const startedAt = performance.now();

      try {
        const page = await provider.fetch(request, signal);
        const quality = assessFetchedPageQuality(page);

        emitWebDiagnostic(onDiagnostic, {
          type: "web-fetch-attempt",
          providerId: page.providerId || provider.id,
          attempt: 1,
          fallback: false,
          outcome: quality.ok ? "success" : "low_quality",
          selected: true,
          durationMs: Math.round(performance.now() - startedAt),
          contentChars: quality.contentChars,
          qualityCode: quality.code,
        });

        return page;
      } catch (error) {
        emitWebDiagnostic(onDiagnostic, {
          type: "web-fetch-attempt",
          providerId:
            error instanceof WebProviderError
              ? error.providerId || provider.id
              : provider.id,
          attempt: 1,
          fallback: false,
          outcome: "error",
          selected: false,
          durationMs: Math.round(performance.now() - startedAt),
          ...diagnosticError(error),
        });

        throw error;
      }
    },
  };
}
