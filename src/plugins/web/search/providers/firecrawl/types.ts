export interface FirecrawlSearchMetadata {
  readonly title?: string;
  readonly description?: string;
  readonly sourceURL?: string;
  readonly url?: string;
  readonly statusCode?: number;
  readonly publishedTime?: string | null;
}

export interface FirecrawlSearchWebResult {
  readonly title?: string;
  readonly description?: string;
  readonly url?: string;
  readonly markdown?: string;
  readonly position?: number;
  readonly metadata?: FirecrawlSearchMetadata;
}

export interface FirecrawlSearchNewsResult {
  readonly title?: string;
  readonly snippet?: string;
  readonly url?: string;
  readonly date?: string | null;
  readonly position?: number;
}

export interface FirecrawlSearchData {
  readonly web?: readonly FirecrawlSearchWebResult[];
  readonly news?: readonly FirecrawlSearchNewsResult[];
}

export interface FirecrawlSearchResponse {
  readonly success?: boolean;
  readonly data?: FirecrawlSearchData;
  readonly error?: string;
  readonly code?: string;
  readonly creditsUsed?: number;
}

export interface FirecrawlSearchSource {
  readonly type: "web" | "news";
}

export interface FirecrawlSearchRequestBody {
  readonly query: string;
  readonly limit: number;
  readonly sources: readonly FirecrawlSearchSource[];
}
