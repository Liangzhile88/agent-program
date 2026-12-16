import { WebFetchProviderError } from "../../../shared/errors.js";
import type { FetchedPage } from "../../types.js";
import { extractHtmlPage } from "./html.js";
import type { DirectFetchResponse } from "./types.js";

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

function isHtmlContentType(contentType: string): boolean {
  return (
    contentType === "text/html" ||
    contentType === "application/xhtml+xml"
  );
}

export function mapDirectFetchResponse(
  targetUrl: string,
  response: DirectFetchResponse,
): FetchedPage {
  const html = isHtmlContentType(response.contentType);
  let title = "";
  let content: string;
  let publishedAt: string | null = null;

  if (html) {
    const extracted = extractHtmlPage(response.text);
    title = extracted.title;
    content = extracted.content;
    publishedAt = extracted.publishedAt;
  } else {
    content = response.text.replace(/\r\n?/gu, "\n").trim();
  }

  if (content.length === 0) {
    throw new WebFetchProviderError(
      "direct",
      "直接抓取没有提取到可用正文。",
      { status: response.status, code: "empty_content" },
    );
  }

  if (title.length === 0) {
    title = deriveTitle(content);
  }

  return {
    providerId: "direct",
    url: response.finalUrl || targetUrl,
    title: title.slice(0, 300),
    content,
    publishedAt,
  };
}
