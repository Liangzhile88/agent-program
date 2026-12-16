import {
  WebFetchInputError,
  WebProviderError,
} from "../../shared/errors.js";
import {
  diagnosticError,
  emitWebDiagnostic,
  type WebDiagnosticHandler,
} from "../../shared/diagnostics.js";
import {
  ProviderFailoverState,
  type FailoverStateOptions,
} from "../../shared/failover.js";
import type {
  FetchProvider,
  FetchRequest,
  FetchedPage,
} from "../types.js";
import {
  FetchAllProvidersFailedError,
  type FetchAttemptFailure,
} from "./adaptive-provider.js";
import {
  assessFetchedPageQuality,
  isBetterLowQuality,
  type LowQualityFetchCandidate,
} from "./quality.js";

export interface OrderedFetchProviderOptions extends FailoverStateOptions {
  readonly providers: readonly FetchProvider[];
  readonly maxProvidersPerCall?: number;
  readonly onDiagnostic?: WebDiagnosticHandler;
}

export interface OrderedFetchProvider extends FetchProvider {
  readonly id: "ordered";
}

function shouldFailover(error: WebProviderError): boolean {
  if (error.code === "empty_content") {
    return true;
  }

  const status = error.status;

  if (status === 400 || status === 404 || status === 410) {
    return false;
  }

  return true;
}

function attemptFailure(
  providerId: string,
  error: unknown,
): FetchAttemptFailure {
  return {
    providerId,
    error: error instanceof Error ? error.message : String(error),
    ...(error instanceof WebProviderError
      ? {
          status: error.status,
          code: error.code,
          retryable: error.retryable,
        }
      : {}),
  };
}

function selectLowQualityPage(
  best: LowQualityFetchCandidate,
  onDiagnostic: WebDiagnosticHandler | undefined,
): FetchedPage {
  emitWebDiagnostic(onDiagnostic, {
    type: "web-fetch-selected",
    providerId: best.providerId,
    lowQuality: true,
    contentChars: best.quality.contentChars,
    qualityCode: best.quality.code,
  });
  return best.page;
}

export function createOrderedFetchProvider(
  options: OrderedFetchProviderOptions,
): OrderedFetchProvider {
  if (options.providers.length === 0) {
    throw new Error("ordered web-fetch 至少需要一个可用 Provider。");
  }

  const capabilities = {
    maxUrlLength: Math.max(
      ...options.providers.map(
        (provider) => provider.capabilities.maxUrlLength,
      ),
    ),
    returnsMarkdown: options.providers.some(
      (provider) => provider.capabilities.returnsMarkdown,
    ),
  };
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
    label: "Ordered Fetch",
    capabilities,
    fetch: async (
      request: FetchRequest,
      signal?: AbortSignal,
    ): Promise<FetchedPage> => {
      const eligible = options.providers.filter(
        (provider) =>
          request.url.length <= provider.capabilities.maxUrlLength,
      );
      const usable = eligible.filter(
        (provider) => !health.isUnavailable(provider.id),
      );

      if (usable.length === 0) {
        throw new FetchAllProvidersFailedError([]);
      }

      const ready = usable.filter((provider) =>
        health.isReady(provider.id),
      );
      const candidates = (ready.length > 0 ? ready : usable).slice(
        0,
        maxProviders,
      );
      const attempts: FetchAttemptFailure[] = [];
      let bestLowQuality: LowQualityFetchCandidate | undefined;

      for (const [index, provider] of candidates.entries()) {
        const startedAt = performance.now();
        const attempt = index + 1;
        const fallback = index > 0;

        try {
          const page = await provider.fetch(request, signal);
          const durationMs = Math.round(performance.now() - startedAt);
          const quality = assessFetchedPageQuality(page);
          const providerId = page.providerId || provider.id;

          health.recordSuccess(provider.id);

          if (quality.ok) {
            emitWebDiagnostic(options.onDiagnostic, {
              type: "web-fetch-attempt",
              providerId,
              attempt,
              fallback,
              outcome: "success",
              selected: true,
              durationMs,
              contentChars: quality.contentChars,
              qualityCode: quality.code,
            });
            return page;
          }

          emitWebDiagnostic(options.onDiagnostic, {
            type: "web-fetch-attempt",
            providerId,
            attempt,
            fallback,
            outcome: "low_quality",
            selected: false,
            durationMs,
            contentChars: quality.contentChars,
            qualityCode: quality.code,
          });

          if (isBetterLowQuality(quality, bestLowQuality?.quality)) {
            bestLowQuality = { page, providerId, quality };
          }
        } catch (error) {
          const durationMs = Math.round(performance.now() - startedAt);
          emitWebDiagnostic(options.onDiagnostic, {
            type: "web-fetch-attempt",
            providerId:
              error instanceof WebProviderError
                ? error.providerId || provider.id
                : provider.id,
            attempt,
            fallback,
            outcome: "error",
            selected: false,
            durationMs,
            ...diagnosticError(error),
          });

          if (signal?.aborted === true) {
            throw error;
          }

          if (error instanceof WebFetchInputError) {
            throw error;
          }

          attempts.push(attemptFailure(provider.id, error));

          if (error instanceof WebProviderError) {
            health.recordFailure(provider.id, error);

            if (!shouldFailover(error)) {
              if (bestLowQuality !== undefined) {
                return selectLowQualityPage(
                  bestLowQuality,
                  options.onDiagnostic,
                );
              }
              throw new FetchAllProvidersFailedError(attempts);
            }
          }
        }
      }

      if (bestLowQuality !== undefined) {
        return selectLowQualityPage(bestLowQuality, options.onDiagnostic);
      }

      throw new FetchAllProvidersFailedError(attempts);
    },
  };
}