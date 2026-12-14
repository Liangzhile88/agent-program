export interface FirecrawlScrapeMetadata {
  readonly title?: string;
  readonly description?: string;
  readonly sourceURL?: string;
  readonly url?: string;
  readonly statusCode?: number;
  readonly publishedTime?: string | null;
}

export interface FirecrawlScrapeData {
  readonly markdown?: string;
  readonly metadata?: FirecrawlScrapeMetadata;
}

export interface FirecrawlScrapeResponse {
  readonly success?: boolean;
  readonly data?: FirecrawlScrapeData;
  readonly error?: string;
  readonly code?: string;
  readonly creditsUsed?: number;
}

export interface FirecrawlScrapeRequestBody {
  readonly url: string;
  readonly formats: readonly string[];
  readonly onlyMainContent: boolean;
}
