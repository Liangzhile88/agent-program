export interface TavilyExtractResult {
  readonly url?: string;
  readonly raw_content?: string;
  readonly published_date?: string | null;
}

export interface TavilyExtractFailedResult {
  readonly url?: string;
  readonly error?: string;
}

export interface TavilyExtractResponse {
  readonly results?: readonly TavilyExtractResult[];
  readonly failed_results?: readonly TavilyExtractFailedResult[];
  readonly response_time?: number;
  readonly request_id?: string;
  readonly usage?: {
    readonly credits?: number;
  };
}

export interface TavilyExtractRequestBody {
  readonly urls: readonly string[];
  readonly extract_depth: "basic" | "advanced";
  readonly format: "markdown" | "text";
  readonly include_published_date: boolean;
  readonly include_usage: boolean;
}
