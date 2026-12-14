import { WebFetchProviderError } from "../../../shared/errors.js";
import type { FetchedPage } from "../../types.js";
import type { FirecrawlScrapeResponse } from "./types.js";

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

export function mapFirecrawlScrapeResponse(
  url: string,
  response: FirecrawlScrapeResponse,
): FetchedPage {
  if (response.success === false) {
    throw new WebFetchProviderError(
      "firecrawl",
      response.error?.trim() || "Firecrawl 抓取失败。",
      { code: response.code?.trim() || "provider_failed" },
    );
  }

  const content = response.data?.markdown?.trim();

  if (content === undefined || content.length === 0) {
    throw new WebFetchProviderError(
      "firecrawl",
      "Firecrawl 没有返回可用正文。",
      { code: "empty_content" },
    );
  }

  const metadata = response.data?.metadata;

  return {
    providerId: "firecrawl",
    url: metadata?.sourceURL?.trim() || metadata?.url?.trim() || url,
    title: metadata?.title?.trim() || deriveTitle(content),
    content,
    publishedAt: metadata?.publishedTime?.trim() || null,
  };
}
