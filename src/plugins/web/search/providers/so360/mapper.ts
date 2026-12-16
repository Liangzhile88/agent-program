import type { SearchHit } from "../../types.js";
import { decodeHtmlEntities, stripHtml } from "./html.js";
import type { So360SearchResult } from "./types.js";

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

function resolveResultUrl(
  href: string,
  dataMdUrl: string,
  baseUrl: string,
): string | null {
  const candidate = (dataMdUrl || href).trim();

  if (candidate.length === 0 || candidate.startsWith("#")) {
    return null;
  }

  if (!dataMdUrl && /(^|\/\/)(www\.)?so\.com\/link/iu.test(candidate)) {
    return null;
  }

  let parsed: URL;

  try {
    parsed = new URL(candidate, baseUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  return parsed.href;
}

function snippetFor(html: string, start: number, end: number): string {
  const section = html.slice(start, end);
  const pattern =
    /<(p|div|span)\b[^>]*class\s*=\s*["'][^"']*res-desc[^"']*["'][^>]*>([\s\S]*?)<\/\1\s*>/iu;
  const match = pattern.exec(section);
  return match?.[2] === undefined ? "" : stripHtml(match[2]);
}

export function parseSo360Html(
  html: string,
  baseUrl: string,
): So360SearchResult[] {
  const headings: Array<{
    readonly start: number;
    readonly end: number;
    readonly anchorMarkup: string;
  }> = [];
  const headingPattern =
    /<h3\b[^>]*class\s*=\s*["'][^"']*(?:res-title|g-title)[^"']*["'][^>]*>([\s\S]*?)<\/h3\s*>/giu;
  let headingMatch: RegExpExecArray | null;

  while ((headingMatch = headingPattern.exec(html)) !== null) {
    headings.push({
      start: headingMatch.index,
      end: headingPattern.lastIndex,
      anchorMarkup: headingMatch[1] ?? "",
    });
  }

  return headings.flatMap((heading, index) => {
    const anchorPattern = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/iu;
    const anchorMatch = anchorPattern.exec(heading.anchorMarkup);

    if (anchorMatch === null) {
      return [];
    }

    const attributes = parseAttributes(anchorMatch[1] ?? "");
    const title = stripHtml(anchorMatch[2] ?? "");
    const url = resolveResultUrl(
      attributes.href ?? "",
      attributes["data-mdurl"] ?? "",
      baseUrl,
    );

    if (title.length === 0 || url === null) {
      return [];
    }

    const sectionEnd = headings[index + 1]?.start ?? html.length;
    const snippet = snippetFor(html, heading.end, sectionEnd);
    return [
      {
        title,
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

export function mapSo360SearchResults(
  results: readonly So360SearchResult[],
  limit: number,
): SearchHit[] {
  return results.slice(0, limit).map((result, index) => ({
    providerId: "360",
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
