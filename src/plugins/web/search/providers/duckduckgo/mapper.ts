import type { SearchHit } from "../../types.js";
import { decodeHtmlEntities, stripHtml } from "./html.js";
import type { DuckDuckGoSearchResult } from "./types.js";

interface ParsedAttributes {
  readonly [name: string]: string;
}

function parseAttributes(source: string): ParsedAttributes {
  const attributes: Record<string, string> = {};
  const pattern =
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gu;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(source)) !== null) {
    const name = match[1]?.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";

    if (name !== undefined) {
      attributes[name] = decodeHtmlEntities(value);
    }
  }

  return attributes;
}

function classTokens(attributes: ParsedAttributes): string[] {
  return (attributes.class ?? "")
    .toLowerCase()
    .split(/\s+/u)
    .filter((token) => token.length > 0);
}

function resolveResultUrl(rawHref: string, baseUrl: string): string | null {
  const href = rawHref.trim();

  if (href.length === 0 || href.startsWith("#")) {
    return null;
  }

  let parsed: URL;

  try {
    parsed = new URL(href.startsWith("//") ? `https:${href}` : href, baseUrl);
  } catch {
    return null;
  }

  if (
    /(^|\.)duckduckgo\.com$/iu.test(parsed.hostname) &&
    /^\/l\/?$/u.test(parsed.pathname)
  ) {
    const target = parsed.searchParams.get("uddg");

    if (target === null || target.trim().length === 0) {
      return null;
    }

    try {
      parsed = new URL(target);
    } catch {
      return null;
    }
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  if (
    /(^|\.)duckduckgo\.com$/iu.test(parsed.hostname) &&
    parsed.pathname === "/y.js"
  ) {
    return null;
  }

  return parsed.href;
}

function snippetFor(
  html: string,
  start: number,
  end: number,
): string {
  const section = html.slice(start, end);
  const pattern =
    /<(a|div|span|p|td)\b[^>]*class\s*=\s*["'][^"']*(?:result__snippet|result-snippet)[^"']*["'][^>]*>([\s\S]*?)<\/\1\s*>/iu;
  const match = pattern.exec(section);
  return match?.[2] === undefined ? "" : stripHtml(match[2]);
}

export function parseDuckDuckGoHtml(
  html: string,
  baseUrl: string,
): DuckDuckGoSearchResult[] {
  const anchors: Array<{
    readonly start: number;
    readonly end: number;
    readonly href: string;
    readonly title: string;
  }> = [];
  const anchorPattern = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/giu;
  let match: RegExpExecArray | null;

  while ((match = anchorPattern.exec(html)) !== null) {
    const attributes = parseAttributes(match[1] ?? "");
    const classes = classTokens(attributes);

    if (
      !classes.includes("result__a") &&
      !classes.includes("result-link")
    ) {
      continue;
    }

    const title = stripHtml(match[2] ?? "");
    const href = attributes.href ?? "";

    if (title.length === 0 || href.length === 0) {
      continue;
    }

    anchors.push({
      start: match.index,
      end: anchorPattern.lastIndex,
      href,
      title,
    });
  }

  return anchors.flatMap((anchor, index) => {
    const url = resolveResultUrl(anchor.href, baseUrl);

    if (url === null) {
      return [];
    }

    const sectionEnd = anchors[index + 1]?.start ?? html.length;
    const snippet = snippetFor(html, anchor.end, sectionEnd);
    return [
      {
        title: anchor.title,
        url,
        snippet,
      },
    ];
  });
}

function siteName(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export function mapDuckDuckGoSearchResults(
  results: readonly DuckDuckGoSearchResult[],
  limit: number,
): SearchHit[] {
  return results.slice(0, limit).map((result, index) => ({
    providerId: "duckduckgo",
    title: result.title,
    url: result.url,
    snippet: result.snippet,
    summary: result.snippet,
    content: null,
    siteName: siteName(result.url),
    publishedAt: null,
    rankScore: 1 / (index + 1),
    authority: null,
  }));
}
