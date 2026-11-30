import { WebFetchProviderError } from "../../../shared/errors.js";
import type { FetchedPage } from "../../types.js";
import type { TavilyExtractResponse } from "./types.js";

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
    );
  }

  return {
    providerId: "tavily",
    url: result?.url ?? url,
    title: "",
    content,
  };
}
