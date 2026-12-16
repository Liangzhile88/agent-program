import { WebFetchProviderError } from "../../../shared/errors.js";
import type { FetchedPage } from "../../types.js";
import type { JinaFetchResponse } from "./types.js";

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

function validHttpUrl(value: string | undefined): string | null {
  if (value === undefined || value.trim().length === 0) {
    return null;
  }

  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

function parseBodyMetadata(content: string): {
  readonly metadata: Readonly<Record<string, string>>;
  readonly body: string;
} {
  const normalized = content.replace(/\r\n?/gu, "\n");
  const marker = /(^|\n)Markdown Content:[ \t]*\n/iu.exec(normalized);

  if (marker === null) {
    return { metadata: {}, body: normalized.trim() };
  }

  const headerBlock = normalized.slice(0, marker.index).trim();
  const metadata: Record<string, string> = {};

  for (const line of headerBlock.split("\n")) {
    const match = /^([A-Za-z][A-Za-z ]{1,30}):[ \t]*(.*)$/u.exec(line.trim());

    if (match?.[1] !== undefined && match[2] !== undefined) {
      metadata[match[1].trim().toLowerCase()] = match[2].trim();
    }
  }

  const bodyStart = marker.index + marker[0].length;
  return {
    metadata,
    body: normalized.slice(bodyStart).trim(),
  };
}

export function mapJinaFetchResponse(
  targetUrl: string,
  response: JinaFetchResponse,
): FetchedPage {
  const parsed = parseBodyMetadata(response.content);
  const content = parsed.body;

  if (content.length === 0) {
    throw new WebFetchProviderError(
      "jina",
      "Jina Reader 没有返回可用正文。",
      { status: 200, code: "empty_content" },
    );
  }

  const title =
    response.title?.trim() ||
    parsed.metadata.title ||
    deriveTitle(content);
  const publishedAt =
    response.publishedAt?.trim() ||
    parsed.metadata["published time"] ||
    null;
  const url =
    validHttpUrl(response.url) ??
    validHttpUrl(parsed.metadata["url source"]) ??
    targetUrl;

  return {
    providerId: "jina",
    url,
    title: title.slice(0, 300),
    content,
    publishedAt,
  };
}
