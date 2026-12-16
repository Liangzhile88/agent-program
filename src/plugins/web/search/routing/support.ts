import type {
  SearchCapabilities,
  SearchFilters,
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

export interface AdaptedSearchRequest {
  readonly request: SearchRequest;
  readonly droppedFilters: readonly string[];
  readonly degraded: boolean;
}

export function adaptSearchRequestForProvider(
  provider: SearchProvider,
  request: SearchRequest,
): AdaptedSearchRequest | null {
  const capabilities = provider.capabilities;

  if (!capabilities.searchTypes.includes(request.searchType)) {
    return null;
  }
  if (!capabilities.supportsContent && request.needContent) {
    return null;
  }

  const limit = Math.max(
    capabilities.minLimit,
    Math.min(request.limit, capabilities.maxLimit),
  );
  const droppedFilters: string[] = [];
  let filters: SearchFilters | undefined;

  if (request.filters !== undefined) {
    const source = request.filters;
    const includeDomains = capabilities.supportsSiteFilter
      ? source.includeDomains
      : undefined;
    const excludeDomains = capabilities.supportsSiteFilter
      ? source.excludeDomains
      : undefined;
    const languages = capabilities.supportsLanguageFilter
      ? source.languages
      : undefined;
    const publishedAfter = capabilities.supportsDateFilter
      ? source.publishedAfter
      : undefined;
    const publishedBefore = capabilities.supportsDateFilter
      ? source.publishedBefore
      : undefined;

    if (!capabilities.supportsSiteFilter) {
      if ((source.includeDomains?.length ?? 0) > 0) {
        droppedFilters.push("includeDomains");
      }
      if ((source.excludeDomains?.length ?? 0) > 0) {
        droppedFilters.push("excludeDomains");
      }
    }
    if (!capabilities.supportsLanguageFilter) {
      if ((source.languages?.length ?? 0) > 0) {
        droppedFilters.push("languages");
      }
    }
    if (!capabilities.supportsDateFilter) {
      if (source.publishedAfter !== undefined) {
        droppedFilters.push("publishedAfter");
      }
      if (source.publishedBefore !== undefined) {
        droppedFilters.push("publishedBefore");
      }
    }

    const adaptedFilters: SearchFilters = {
      ...(includeDomains === undefined ? {} : { includeDomains }),
      ...(excludeDomains === undefined ? {} : { excludeDomains }),
      ...(source.excludeTerms === undefined
        ? {}
        : { excludeTerms: source.excludeTerms }),
      ...(source.exactPhrases === undefined
        ? {}
        : { exactPhrases: source.exactPhrases }),
      ...(languages === undefined ? {} : { languages }),
      ...(publishedAfter === undefined ? {} : { publishedAfter }),
      ...(publishedBefore === undefined ? {} : { publishedBefore }),
    };

    if (Object.keys(adaptedFilters).length > 0) {
      filters = adaptedFilters;
    }
  }

  const adaptedRequest: SearchRequest = {
    query: request.query,
    ...(request.originalQuestion === undefined
      ? {}
      : { originalQuestion: request.originalQuestion }),
    limit,
    needContent: request.needContent,
    searchType: request.searchType,
    ...(request.localization === undefined
      ? {}
      : { localization: request.localization }),
    ...(filters === undefined ? {} : { filters }),
  };

  return {
    request: adaptedRequest,
    droppedFilters,
    degraded: droppedFilters.length > 0 || limit !== request.limit,
  };
}
