import {
  WebFetchInputError,
  WebProviderError,
} from "../../shared/errors.js";
import {
  diagnosticError,
  emitWebDiagnostic,
  type WebDiagnosticHandler,
} from "../../shared/diagnostics.js";
import type {
  FetchCapabilities,
  FetchProvider,
  FetchRequest,
  FetchedPage,
} from "../types.js";
import {
  assessFetchedPageQuality,
  isBetterLowQuality,
  type LowQualityFetchCandidate,
} from "./quality.js";

export interface FetchAttemptFailure {
  readonly providerId: string;
  readonly error: string;
  readonly status?: number | null;
  readonly code?: string | null;
  readonly retryable?: boolean;
}

export class FetchAllProvidersFailedError extends Error {
  readonly attempts: readonly FetchAttemptFailure[];

  constructor(attempts: readonly FetchAttemptFailure[]) {
    super(
      attempts.length === 0
        ? "没有可用的 Fetch Provider。"
        : `所有 Fetch Provider 均失败：${attempts.map((attempt) => `${attempt.providerId}: ${attempt.error}`).join("; ")}`,
    );
    this.name = "FetchAllProvidersFailedError";
    this.attempts = attempts;
  }
}

export interface AdaptiveFetchProviderOptions {
  readonly providers: readonly FetchProvider[];
  readonly maxProvidersPerCall?: number;
  readonly onDiagnostic?: WebDiagnosticHandler;
}

export interface AdaptiveFetchProvider extends FetchProvider {
  readonly id: "auto";
}

export function createAdaptiveFetchProvider(
  options: AdaptiveFetchProviderOptions,
): AdaptiveFetchProvider {
  if (options.providers.length === 0) {
    throw new Error("auto web-fetch 至少需要一个可用 Provider。");
  }

  const capabilities: FetchCapabilities = {
    maxUrlLength: Math.max(
      ...options.providers.map((provider) => provider.capabilities.maxUrlLength),
    ),
    returnsMarkdown: options.providers.some(
      (provider) => provider.capabilities.returnsMarkdown,
    ),
  };
  const maxProviders = Math.max(
    1,
    Math.min(options.maxProvidersPerCall ?? 2, options.providers.length),
  );

  return {
    id: "auto",
    label: "Auto Fetch",
    capabilities,
    fetch: async (
      request: FetchRequest,
      signal?: AbortSignal,
    ): Promise<FetchedPage> => {
      const attempts: FetchAttemptFailure[] = [];
      let bestLowQuality: LowQualityFetchCandidate | undefined;

      for (const [index, provider] of options.providers
        .slice(0, maxProviders)
        .entries()) {
        const startedAt = performance.now();
        const attempt = index + 1;
        const fallback = index > 0;

        try {
          const page = await provider.fetch(request, signal);
          const durationMs = Math.round(performance.now() - startedAt);
          const quality = assessFetchedPageQuality(page);
          const providerId = page.providerId || provider.id;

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
          if (error instanceof WebFetchInputError) {
            throw error;
          }
          if (signal?.aborted === true) {
            throw error;
          }
          attempts.push({
            providerId: provider.id,
            error: error instanceof Error ? error.message : String(error),
            ...(error instanceof WebProviderError
              ? {
                  status: error.status,
                  code: error.code,
                  retryable: error.retryable,
                }
              : {}),
          });
        }
      }

      if (bestLowQuality !== undefined) {
        emitWebDiagnostic(options.onDiagnostic, {
          type: "web-fetch-selected",
          providerId: bestLowQuality.providerId,
          lowQuality: true,
          contentChars: bestLowQuality.quality.contentChars,
          qualityCode: bestLowQuality.quality.code,
        });
        return bestLowQuality.page;
      }

      throw new FetchAllProvidersFailedError(attempts);
    },
  };
}
