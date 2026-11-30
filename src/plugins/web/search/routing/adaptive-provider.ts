import type {
  SearchCapabilities,
  SearchHit,
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../types.js";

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
}

export interface AdaptiveSearchProvider extends SearchProvider {
  readonly id: "auto";
}

function union<T>(values: readonly (readonly T[])[]): T[] {
  return [...new Set(values.flatMap((value) => [...value]))];
}

function combinedCapabilities(
  providers: readonly SearchProvider[],
): SearchCapabilities {
  return {
    searchTypes: union(providers.map((provider) => provider.capabilities.searchTypes)),
    supportsContent: providers.some((provider) => provider.capabilities.supportsContent),
    supportsDateFilter: providers.some((provider) => provider.capabilities.supportsDateFilter),
    supportsSiteFilter: providers.some((provider) => provider.capabilities.supportsSiteFilter),
    supportsLanguageFilter: providers.some((provider) => provider.capabilities.supportsLanguageFilter),
    minLimit: Math.min(...providers.map((provider) => provider.capabilities.minLimit)),
    maxLimit: Math.max(...providers.map((provider) => provider.capabilities.maxLimit)),
  };
}

function supportsRequest(
  provider: SearchProvider,
  request: SearchRequest,
): boolean {
  if (!provider.capabilities.searchTypes.includes(request.searchType)) {
    return false;
  }
  if (!provider.capabilities.supportsContent && request.needContent) {
    return false;
  }
  if (
    (request.filters?.languages?.length ?? 0) > 0 &&
    !provider.capabilities.supportsLanguageFilter
  ) {
    return false;
  }
  if (
    ((request.filters?.includeDomains?.length ?? 0) > 0 ||
      (request.filters?.excludeDomains?.length ?? 0) > 0) &&
    !provider.capabilities.supportsSiteFilter
  ) {
    return false;
  }
  if (
    (request.filters?.publishedAfter !== undefined ||
      request.filters?.publishedBefore !== undefined) &&
    !provider.capabilities.supportsDateFilter
  ) {
    return false;
  }
  return (
    request.limit >= provider.capabilities.minLimit &&
    request.limit <= provider.capabilities.maxLimit
  );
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

  const capabilities = combinedCapabilities(options.providers);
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
      const eligible = options.providers.filter((provider) =>
        supportsRequest(provider, request),
      );
      if (eligible.length === 0) {
        throw new Error("没有满足当前能力和参数要求的搜索 Provider。");
      }

      const attempts = [choose(eligible)];
      const second = ordered(eligible).find(
        (provider) => provider !== attempts[0],
      );
      if (second !== undefined) {
        attempts.push(second);
      }

      let lastError: unknown;
      for (const provider of attempts.slice(0, 2)) {
        const startedAt = performance.now();
        try {
          const response = await provider.search(request, signal);
          const latencyMs = Math.round(performance.now() - startedAt);
          const quality = qualityScore(
            provider.id,
            response.results,
            request.limit,
          );
          record(provider.id, quality, latencyMs, true);
          if (response.results.length > 0 && quality >= threshold) {
            return response;
          }
        } catch (error) {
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
