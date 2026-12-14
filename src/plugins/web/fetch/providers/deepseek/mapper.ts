import { WebFetchProviderError } from "../../../shared/errors.js";
import type { FetchedPage } from "../../types.js";
import type { DeepSeekFetchResponse } from "./types.js";

export function mapDeepSeekFetchResponse(
  url: string,
  response: DeepSeekFetchResponse,
): FetchedPage {
  const content = response.content?.trim();

  if (content === undefined || content.length === 0) {
    throw new WebFetchProviderError(
      "deepseek",
      "DeepSeek Fetch 没有返回可用正文。",
    );
  }

  return {
    providerId: "deepseek",
    url,
    title: response.title?.trim() ?? "",
    content,
    publishedAt: null,
  };
}
