import type { SearchHit } from "../../types.js";
import type { SerperSearchResponse } from "./types.js";

function optionalText(value: string | undefined): string | null {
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

export function mapSerperSearchResponse(
  response: SerperSearchResponse,
): SearchHit[] {
  return (response.organic ?? []).flatMap((result) => {
    const url = result.link?.trim();

    if (url === undefined || url.length === 0) {
      return [];
    }

    const position =
      typeof result.position === "number" && result.position > 0
        ? result.position
        : null;
    return [
      {
        providerId: "serper",
        title: result.title?.trim() ?? "",
        url,
        snippet: result.snippet?.trim() ?? "",
        summary: result.snippet?.trim() ?? "",
        content: null,
        siteName: siteName(url),
        publishedAt: optionalText(result.date),
        rankScore: position === null ? null : 1 / position,
        authority: null,
      },
    ];
  });
}
