export interface TavilySearchResult {
  readonly title?: string;
  readonly url?: string;
  readonly content?: string;
  readonly score?: number;
  readonly raw_content?: string | null;
  readonly published_date?: string | null;
}

export interface TavilySearchResponse {
  readonly query?: string;
  readonly results?: readonly TavilySearchResult[];
  readonly response_time?: number;
  readonly request_id?: string;
  readonly usage?: {
    readonly credits?: number;
  };
}

export interface TavilySearchRequestBody {
  readonly query: string;
  readonly search_depth: "advanced" | "basic" | "fast" | "ultra-fast";
  readonly max_results: number;
  readonly topic: "general" | "news";
  readonly include_raw_content: "markdown" | false;
  readonly include_published_date: boolean;
  readonly include_domains?: readonly string[];
  readonly exclude_domains?: readonly string[];
  readonly start_date?: string;
  readonly end_date?: string;
}
