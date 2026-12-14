import { WebFetchProviderError } from "../../../shared/errors.js";
import type { FetchedPage } from "../../types.js";
import type { TavilyExtractResponse } from "./types.js";

function deriveTitle(content: string): string {
  for (const line of content.split("\n", 10)) {
    const heading =
      /^[ \t]{0,3}#{1,3}[ \t]+(.+?)[ \t]*$/u.exec(line)?.[1]?.trim();

    if (heading !== undefined && heading.length > 0) {
      return heading.slice(0, 200);
    }
  }

  return "";
}

export function mapTavilyExtractResponse(
  url: string,
  response: TavilyExtractResponse,
): FetchedPage {
  const result = response.results?.find(
    (candidate) => candidate.url === url,
  ) ?? response.results?.[0];
  const content = result?.raw_content?.trim();

  if (content === undefined || content.length === 0) {
    const failed = response.failed_results?.find(
      (candidate) => candidate.url === url,
    ) ?? response.failed_results?.[0];
    throw new WebFetchProviderError(
      "tavily",
      failed?.error ?? "Tavily Extract 没有返回可用正文。",
      failed === undefined
        ? { code: "empty_content" }
        : { code: "provider_failed" },
    );
  }

  return {
    providerId: "tavily",
    url: result?.url ?? url,
    title: deriveTitle(content),
    content,
    publishedAt: result?.published_date?.trim() || null,
  };
}
