import { WebSearchProviderError } from "../../../shared/errors.js";
import type { SearchHit } from "../../types.js";
import type {
  DeepSeekSearchResponse,
  DeepSeekSearchResult,
} from "./types.js";

function text(value: string | undefined): string {
  return value?.trim() ?? "";
}

function optionalText(
  value: string | null | undefined,
): string | null {
  const normalized = value?.trim();
  return normalized === undefined || normalized.length === 0
    ? null
    : normalized;
}

function mapResult(result: DeepSeekSearchResult): SearchHit {
  const url = result.url?.trim();

  if (url === undefined || url.length === 0) {
    throw new WebSearchProviderError(
      "deepseek",
      "DeepSeek Search 返回了缺少 URL 的结果。",
    );
  }

  return {
    providerId: "deepseek",
    title: text(result.title),
    url,
    snippet: text(result.snippet),
    summary: text(result.summary),
    content: optionalText(result.content),
    siteName: optionalText(result.site_name),
    publishedAt: optionalText(result.date),
    rankScore:
      typeof result.rerank_score === "number"
        ? result.rerank_score
        : null,
    authority:
      typeof result.authority === "number" ? result.authority : null,
  };
}

export function mapDeepSeekSearchResponse(
  response: DeepSeekSearchResponse,
): SearchHit[] {
  return (response.results ?? []).map(mapResult);
}
