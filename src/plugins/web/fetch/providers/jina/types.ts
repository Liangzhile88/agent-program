export interface JinaFetchResponse {
  readonly content: string;
  readonly title?: string;
  readonly url?: string;
  readonly publishedAt?: string | null;
}
