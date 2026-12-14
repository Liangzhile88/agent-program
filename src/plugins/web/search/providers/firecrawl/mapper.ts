import { WebSearchProviderError } from "../../../shared/errors.js";
import type { SearchHit, SearchType } from "../../types.js";
import type {
  FirecrawlSearchNewsResult,
  FirecrawlSearchResponse,
  FirecrawlSearchWebResult,
} from "./types.js";

function optionalText(
  value: string | null | undefined,
): string | null {
  const normalized = value?.trim();
  return normalized === undefined || normalized.length === 0
    ? null
    : normalized;
}

function siteName(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function rankScore(position: number | undefined): number | null {
  return typeof position === "number" && position > 0
    ? 1 / position
    : null;
}

function mapWebResult(
  result: FirecrawlSearchWebResult,
): SearchHit | null {
  const url = result.url?.trim();

  if (url === undefined || url.length === 0) {
    return null;
  }

  const summary = result.description?.trim() ?? "";
  return {
    providerId: "firecrawl",
    title: result.metadata?.title?.trim() || result.title?.trim() || "",
    url,
    snippet: summary,
    summary,
    content: null,
    siteName: siteName(url),
    publishedAt: optionalText(result.metadata?.publishedTime),
    rankScore: rankScore(result.position),
    authority: null,
  };
}

function mapNewsResult(
  result: FirecrawlSearchNewsResult,
): SearchHit | null {
  const url = result.url?.trim();

  if (url === undefined || url.length === 0) {
    return null;
  }

  const summary = result.snippet?.trim() ?? "";
  return {
    providerId: "firecrawl",
    title: result.title?.trim() ?? "",
    url,
    snippet: summary,
    summary,
    content: null,
    siteName: siteName(url),
    publishedAt: optionalText(result.date),
    rankScore: rankScore(result.position),
    authority: null,
  };
}

export function mapFirecrawlSearchResponse(
  response: FirecrawlSearchResponse,
  searchType: SearchType,
): SearchHit[] {
  if (response.success === false) {
    throw new WebSearchProviderError(
      "firecrawl",
      response.error?.trim() || "Firecrawl 搜索失败。",
      { code: response.code?.trim() || "provider_failed" },
    );
  }

  if (searchType === "news") {
    return (response.data?.news ?? []).flatMap((result) => {
      const mapped = mapNewsResult(result);
      return mapped === null ? [] : [mapped];
    });
  }

  return (response.data?.web ?? []).flatMap((result) => {
    const mapped = mapWebResult(result);
    return mapped === null ? [] : [mapped];
  });
}
