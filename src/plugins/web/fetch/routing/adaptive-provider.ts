import {
  WebFetchInputError,
  WebProviderError,
} from "../../shared/errors.js";
import type {
  FetchCapabilities,
  FetchProvider,
  FetchRequest,
  FetchedPage,
} from "../types.js";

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

      for (const provider of options.providers.slice(0, maxProviders)) {
        try {
          return await provider.fetch(request, signal);
        } catch (error) {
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

      throw new FetchAllProvidersFailedError(attempts);
    },
  };
}
