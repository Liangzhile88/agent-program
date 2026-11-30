export interface DeepSeekSearchResult {
  readonly rerank_score?: number;
  readonly title?: string;
  readonly url?: string;
  readonly snippet?: string;
  readonly summary?: string;
  readonly content?: string;
  readonly site_name?: string | null;
  readonly date?: string | null;
  readonly authority?: number;
}

export interface DeepSeekSearchResponse {
  readonly results?: readonly DeepSeekSearchResult[];
}

export interface DeepSeekSearchRequestBody {
  readonly query: string;
  readonly count: number;
  readonly ori_question?: string;
  readonly localization?: string;
  readonly need_content: boolean;
}
