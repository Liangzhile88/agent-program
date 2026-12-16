export interface DuckDuckGoSearchRequestBody {
  readonly q: string;
}

export interface DuckDuckGoSearchResult {
  readonly title: string;
  readonly url: string;
  readonly snippet: string;
}
