export interface DeepSeekFetchRequestBody {
  readonly url: string;
}

export interface DeepSeekFetchResponse {
  readonly title?: string;
  readonly content?: string;
}
