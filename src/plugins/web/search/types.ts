export type SearchType = "web" | "news" | "academic" | "image";

export interface SearchFilters {
  readonly includeDomains?: readonly string[];
  readonly excludeDomains?: readonly string[];
  readonly excludeTerms?: readonly string[];
  readonly exactPhrases?: readonly string[];
  readonly languages?: readonly string[];
  readonly publishedAfter?: string;
  readonly publishedBefore?: string;
}

export interface SearchRequest {
  readonly query: string;
  readonly originalQuestion?: string;
  readonly limit: number;
  readonly needContent: boolean;
  readonly searchType: SearchType;
  readonly localization?: string;
  readonly filters?: SearchFilters;
}

export interface SearchHit {
  readonly providerId: string;
  readonly title: string;
  readonly url: string;
  readonly snippet: string;
  readonly summary: string;
  readonly content: string | null;
  readonly siteName: string | null;
  readonly publishedAt: string | null;
  readonly rankScore: number | null;
  readonly authority: number | null;
}

export interface SearchResponse {
  readonly providerId: string;
  readonly query: string;
  readonly results: readonly SearchHit[];
  readonly billable: boolean;
}

export interface SearchCapabilities {
  readonly searchTypes: readonly SearchType[];
  readonly supportsContent: boolean;
  readonly supportsDateFilter: boolean;
  readonly supportsSiteFilter: boolean;
  readonly supportsLanguageFilter: boolean;
  readonly minLimit: number;
  readonly maxLimit: number;
}

export interface SearchProvider {
  readonly id: string;
  readonly label: string;
  readonly capabilities: SearchCapabilities;
  search(
    request: SearchRequest,
    signal?: AbortSignal,
  ): Promise<SearchResponse>;
}
