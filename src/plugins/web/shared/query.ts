import { WebSearchInputError } from "./errors.js";
import type { SearchRequest } from "../search/types.js";

function characterCount(value: string): number {
  return [...value].length;
}

function filterValue(value: string): string {
  return /\s/u.test(value)
    ? `"${value.replaceAll('"', '\\"')}"`
    : value;
}

export interface CompileSearchQueryOptions {
  readonly omitSiteFilters?: boolean;
  readonly omitLanguageFilters?: boolean;
  readonly omitDateFilters?: boolean;
}

export function compileSearchQuery(
  request: SearchRequest,
  options: CompileSearchQueryOptions = {},
): string {
  const query = request.query.trim();

  if (query.length === 0) {
    throw new WebSearchInputError("搜索 query 不能为空。");
  }

  const parts = [query];
  const filters = request.filters;

  if (options.omitSiteFilters !== true) {
    for (const domain of filters?.includeDomains ?? []) {
      parts.push(`site:${domain.trim()}`);
    }

    for (const domain of filters?.excludeDomains ?? []) {
      parts.push(`-site:${domain.trim()}`);
    }
  }

  for (const phrase of filters?.exactPhrases ?? []) {
    parts.push(filterValue(phrase.trim()));
  }

  for (const term of filters?.excludeTerms ?? []) {
    parts.push(`-${filterValue(term.trim())}`);
  }

  if (
    options.omitLanguageFilters !== true &&
    (filters?.languages ?? []).length > 0
  ) {
    parts.push(`lang:${(filters?.languages ?? []).join(",")}`);
  }

  if (options.omitDateFilters !== true) {
    if (filters?.publishedAfter !== undefined) {
      parts.push(`after:${filters.publishedAfter}`);
    }

    if (filters?.publishedBefore !== undefined) {
      parts.push(`before:${filters.publishedBefore}`);
    }
  }

  const compiled = parts.filter((part) => part.length > 0).join(" ");

  if (characterCount(compiled) > 128) {
    throw new WebSearchInputError(
      "搜索 query 加上过滤条件后不能超过 128 个字符。",
    );
  }

  return compiled;
}
