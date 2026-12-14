import {
  WebFetchInputError,
  WebProviderError,
} from "../../shared/errors.js";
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

export interface OrderedFetchProviderOptions extends FailoverStateOptions {
  readonly providers: readonly FetchProvider[];
  readonly maxProvidersPerCall?: number;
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

      for (const provider of candidates) {
        try {
          const page = await provider.fetch(request, signal);

          health.recordSuccess(provider.id);
          return page;
        } catch (error) {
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
              throw new FetchAllProvidersFailedError(attempts);
            }
          }
        }
      }

      throw new FetchAllProvidersFailedError(attempts);
    },
  };
}