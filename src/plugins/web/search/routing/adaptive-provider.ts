import {
  diagnosticError,
  emitWebDiagnostic,
  type WebDiagnosticHandler,
} from "../../shared/diagnostics.js";
import type {
  SearchHit,
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../types.js";
import {
  adaptSearchRequestForProvider,
  combinedSearchCapabilities,
} from "./support.js";

interface ProviderState {
  quality: number;
  success: number;
  latency: number;
  calls: number;
}

export interface AdaptiveSearchProviderOptions {
  readonly providers: readonly SearchProvider[];
  readonly random?: () => number;
  readonly qualityThreshold?: number;
  readonly onDiagnostic?: WebDiagnosticHandler;
}

export interface AdaptiveSearchProvider extends SearchProvider {
  readonly id: "auto";
}

function qualityScore(
  providerId: string,
  results: readonly SearchHit[],
  limit: number,
): number {
  if (results.length === 0) {
    return 0;
  }

  const count = Math.min(results.length / Math.max(limit, 1), 1);
  const complete =
    results.filter((result) => result.title && result.url).length /
    results.length;
  const rankValues = results.flatMap((result) => {
    if (result.rankScore === null) {
      return [];
    }
    return [
      providerId === "deepseek"
        ? Math.min(result.rankScore / 3, 1)
        : Math.min(Math.max(result.rankScore, 0), 1),
    ];
  });
  const rank =
    rankValues.length === 0
      ? 0.5
      : rankValues.reduce((sum, value) => sum + value, 0) /
        rankValues.length;
  const hosts = new Set(
    results.flatMap((result) => {
      try {
        return [new URL(result.url).hostname];
      } catch {
        return [];
      }
    }),
  );
  const diversity = Math.min(hosts.size / Math.min(results.length, 5), 1);
  return 0.25 * count + 0.25 * complete + 0.3 * rank + 0.2 * diversity;
}

export function createAdaptiveSearchProvider(
  options: AdaptiveSearchProviderOptions,
): AdaptiveSearchProvider {
  if (options.providers.length === 0) {
    throw new Error("auto web-search 至少需要一个可用 Provider。");
  }

  const capabilities = combinedSearchCapabilities(options.providers);
  const random = options.random ?? Math.random;
  const threshold = options.qualityThreshold ?? 0.35;
  const state = new Map<string, ProviderState>(
    options.providers.map((provider) => [
      provider.id,
      { quality: 0.5, success: 0.5, latency: 0.5, calls: 0 },
    ]),
  );

  const providerScore = (provider: SearchProvider): number => {
    const value = state.get(provider.id) ?? {
      quality: 0.5,
      success: 0.5,
      latency: 0.5,
      calls: 0,
    };
    const prior = value.calls < 5 ? 0.55 : 0.4;
    return Math.max(
      0.01,
      Math.min(
        1,
        prior +
          0.35 * value.quality +
          0.25 * value.success +
          0.2 * value.latency,
      ),
    );
  };

  const ordered = (
    eligible: readonly SearchProvider[],
  ): SearchProvider[] => {
    return [...eligible].sort(
      (left, right) => providerScore(right) - providerScore(left),
    );
  };

  const choose = (eligible: readonly SearchProvider[]): SearchProvider => {
    const ranked = ordered(eligible);
    if (ranked.length === 1 || random() >= 0.12) {
      return ranked[0]!;
    }
    const weights = ranked.map((provider) => providerScore(provider) ** 2);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let cursor = random() * total;
    for (let index = 0; index < ranked.length; index += 1) {
      cursor -= weights[index] ?? 0;
      if (cursor <= 0) {
        return ranked[index]!;
      }
    }
    return ranked[ranked.length - 1]!;
  };

  const record = (
    providerId: string,
    quality: number,
    latencyMs: number,
    success: boolean,
  ): void => {
    const current = state.get(providerId) ?? {
      quality: 0.5,
      success: 0.5,
      latency: 0.5,
      calls: 0,
    };
    state.set(providerId, {
      quality: current.quality * 0.75 + quality * 0.25,
      success: current.success * 0.75 + (success ? 1 : 0) * 0.25,
      latency:
        current.latency * 0.75 +
        Math.min(5000 / Math.max(latencyMs, 1), 1) * 0.25,
      calls: current.calls + 1,
    });
  };

  return {
    id: "auto",
    label: "Auto Search",
    capabilities,
    search: async (
      request: SearchRequest,
      signal?: AbortSignal,
    ): Promise<SearchResponse> => {
      const compatible = options.providers.flatMap((provider) => {
        const adapted = adaptSearchRequestForProvider(provider, request);
        return adapted === null ? [] : [{ provider, adapted }];
      });
      if (compatible.length === 0) {
        throw new Error("没有满足当前能力和参数要求的搜索 Provider。");
      }

      const adaptedByProvider = new Map(
        compatible.map(({ provider, adapted }) => [provider, adapted]),
      );
      const eligible = compatible.map(({ provider }) => provider);
      const attempts = [choose(eligible)];
      const second = ordered(eligible).find(
        (provider) => provider !== attempts[0],
      );
      if (second !== undefined) {
        attempts.push(second);
      }

      let lastError: unknown;
      for (const [index, provider] of attempts.slice(0, 2).entries()) {
        const startedAt = performance.now();
        const adapted = adaptedByProvider.get(provider);
        const degraded = adapted?.degraded ?? false;
        const droppedFilters = adapted?.droppedFilters ?? [];
        const limitClamped =
          adapted !== undefined && adapted.request.limit !== request.limit;
        const attempt = index + 1;
        const fallback = index > 0;

        try {
          const response = await provider.search(
            adapted?.request ?? request,
            signal,
          );
          const latencyMs = Math.round(performance.now() - startedAt);
          const quality = qualityScore(
            provider.id,
            response.results,
            request.limit,
          );
          record(provider.id, quality, latencyMs, true);
          const accepted =
            response.results.length > 0 && quality >= threshold;
          emitWebDiagnostic(options.onDiagnostic, {
            type: "web-search-attempt",
            providerId: response.providerId || provider.id,
            attempt,
            fallback,
            outcome: accepted
              ? "success"
              : response.results.length === 0
                ? "empty"
                : "low_quality",
            selected: accepted,
            durationMs: latencyMs,
            resultCount: response.results.length,
            qualityScore: Math.round(quality * 100) / 100,
            degraded,
            droppedFilters,
            limitClamped,
          });
          if (accepted) {
            return response;
          }
        } catch (error) {
          const durationMs = Math.round(performance.now() - startedAt);
          emitWebDiagnostic(options.onDiagnostic, {
            type: "web-search-attempt",
            providerId: provider.id,
            attempt,
            fallback,
            outcome: "error",
            selected: false,
            durationMs,
            degraded,
            droppedFilters,
            limitClamped,
            ...diagnosticError(error),
          });
          if (signal?.aborted === true) {
            throw error;
          }
          lastError = error;
          record(provider.id, 0, 0, false);
        }
      }

      if (lastError !== undefined) {
        throw lastError;
      }
      return { providerId: "auto", query: request.query, results: [], billable: false };
    },
  };
}
