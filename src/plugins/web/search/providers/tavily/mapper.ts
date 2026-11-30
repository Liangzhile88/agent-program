import type { SearchHit } from "../../types.js";
import type { TavilySearchResponse } from "./types.js";

function optionalText(value: string | null | undefined): string | null {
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

export function mapTavilySearchResponse(
  response: TavilySearchResponse,
): SearchHit[] {
  return (response.results ?? []).flatMap((result) => {
    const url = result.url?.trim();

    if (url === undefined || url.length === 0) {
      return [];
    }

    return [
      {
        providerId: "tavily",
        title: result.title?.trim() ?? "",
        url,
        snippet: result.content?.trim() ?? "",
        summary: result.content?.trim() ?? "",
        content: optionalText(result.raw_content),
        siteName: siteName(url),
        publishedAt: optionalText(result.published_date),
        rankScore:
          typeof result.score === "number" ? result.score : null,
        authority: null,
      },
    ];
  });
}
