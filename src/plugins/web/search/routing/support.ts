import type {
  SearchCapabilities,
  SearchProvider,
  SearchRequest,
} from "../types.js";

function union<T>(values: readonly (readonly T[])[]): T[] {
  return [...new Set(values.flatMap((value) => [...value]))];
}

export function combinedSearchCapabilities(
  providers: readonly SearchProvider[],
): SearchCapabilities {
  return {
    searchTypes: union(
      providers.map((provider) => provider.capabilities.searchTypes),
    ),
    supportsContent: providers.some(
      (provider) => provider.capabilities.supportsContent,
    ),
    supportsDateFilter: providers.some(
      (provider) => provider.capabilities.supportsDateFilter,
    ),
    supportsSiteFilter: providers.some(
      (provider) => provider.capabilities.supportsSiteFilter,
    ),
    supportsLanguageFilter: providers.some(
      (provider) => provider.capabilities.supportsLanguageFilter,
    ),
    minLimit: Math.min(
      ...providers.map((provider) => provider.capabilities.minLimit),
    ),
    maxLimit: Math.max(
      ...providers.map((provider) => provider.capabilities.maxLimit),
    ),
  };
}

export function supportsSearchRequest(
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