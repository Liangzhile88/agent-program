import type { LlmToolCall } from "../core/llm/types.js";
import { extractEvidenceDateClues } from "../core/runtime/index.js";

const MODEL_SEARCH_RESULTS = 8;
const MODEL_SEARCH_SNIPPET_CHARS = 320;
const MODEL_FETCH_CONTENT_CHARS = 12_000;
const MODEL_IMAGE_RESULTS = 5;
const MODEL_FALLBACK_CHARS = 12_000;

function truncateText(value: string, maximum: number): string {
  const characters = [...value];
  return characters.length <= maximum
    ? value
    : `${characters.slice(0, maximum - 1).join("")}…`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function compactWebSearch(output: Record<string, unknown>): unknown | null {
  if (
    typeof output.providerId !== "string" ||
    typeof output.query !== "string" ||
    !Array.isArray(output.results)
  ) {
    return null;
  }

  const results = output.results.slice(0, MODEL_SEARCH_RESULTS).flatMap(
    (item) => {
      if (!isRecord(item)) {
        return [];
      }
      const source = isRecord(item.source) ? item.source : {};
      const url = stringValue(source.url);
      const title = stringValue(source.title);
      const snippet = truncateText(
        stringValue(item.snippet) ||
          stringValue(item.summary) ||
          stringValue(source.text),
        MODEL_SEARCH_SNIPPET_CHARS,
      );
      const dateClues = extractEvidenceDateClues(
        [title, snippet].filter((part) => part.length > 0).join("\n"),
        3,
      );

      return [
        {
          sourceId: stringValue(source.id),
          title,
          url,
          snippet,
          publishedAt:
            typeof source.publishedAt === "string"
              ? source.publishedAt
              : null,
          ...(dateClues.length === 0 ? {} : { dateClues }),
          rankScore:
            typeof item.rankScore === "number" ? item.rankScore : null,
          authority:
            typeof item.authority === "number" ? item.authority : null,
          hasContent: item.hasContent === true,
        },
      ];
    },
  );

  return {
    ok: true,
    providerId: output.providerId,
    query: output.query,
    results,
    totalResults: output.results.length,
    omittedResults: Math.max(0, output.results.length - results.length),
    filteredCount:
      typeof output.filteredCount === "number"
        ? output.filteredCount
        : 0,
  };
}

function compactWebFetch(output: Record<string, unknown>): unknown | null {
  if (
    output.ok !== true ||
    typeof output.url !== "string" ||
    typeof output.title !== "string" ||
    typeof output.content !== "string"
  ) {
    return null;
  }
  const source = isRecord(output.source) ? output.source : {};
  const offset =
    typeof output.offset === "number" &&
    Number.isInteger(output.offset) &&
    output.offset >= 0
      ? output.offset
      : 0;
  const contentCharacters = [...output.content];
  const visibleCharacters = contentCharacters.slice(
    0,
    MODEL_FETCH_CONTENT_CHARS,
  );
  const content = visibleCharacters.join("");
  const totalCharacters =
    typeof output.totalCharacters === "number"
      ? output.totalCharacters
      : offset + contentCharacters.length;
  const nextOffset =
    offset + visibleCharacters.length < totalCharacters
      ? offset + visibleCharacters.length
      : null;
  const dateClues = extractEvidenceDateClues(content, 6);

  return {
    ok: true,
    providerId: output.providerId,
    url: output.url,
    title: output.title,
    content,
    offset,
    nextOffset,
    cached: output.cached === true,
    totalCharacters,
    truncated: nextOffset !== null,
    publishedAt:
      typeof output.publishedAt === "string"
        ? output.publishedAt
        : null,
    ...(dateClues.length === 0 ? {} : { dateClues }),
    source: {
      id: stringValue(source.id),
      url: stringValue(source.url) || output.url,
      title: stringValue(source.title) || output.title,
      publishedAt:
        typeof source.publishedAt === "string"
          ? source.publishedAt
          : null,
    },
  };
}

function compactImageResult(output: Record<string, unknown>): unknown | null {
  if (!Array.isArray(output.images)) {
    return null;
  }

  return {
    ok: output.ok === true,
    query: stringValue(output.query),
    ...(typeof output.sourceUrl === "string"
      ? { sourceUrl: output.sourceUrl }
      : {}),
    ...(typeof output.text === "string"
      ? { text: truncateText(output.text, MODEL_FALLBACK_CHARS) }
      : {}),
    images: output.images.slice(0, MODEL_IMAGE_RESULTS),
    totalImages: output.images.length,
    omittedImages: Math.max(0, output.images.length - MODEL_IMAGE_RESULTS),
    attempts: Array.isArray(output.attempts) ? output.attempts : [],
  };
}

export function compactToolOutputForModel(
  call: LlmToolCall,
  output: unknown,
): string {
  if (isRecord(output)) {
    const compact =
      call.name === "web-search"
        ? compactWebSearch(output)
        : call.name === "web-fetch"
          ? compactWebFetch(output)
          : call.name === "web-assets" ||
              call.name === "web-image-search"
            ? compactImageResult(output)
            : null;

    if (compact !== null) {
      return JSON.stringify(compact);
    }
  }

  if (typeof output === "string") {
    return truncateText(output, MODEL_FALLBACK_CHARS);
  }

  try {
    return truncateText(JSON.stringify(output) ?? String(output), MODEL_FALLBACK_CHARS);
  } catch {
    return truncateText(String(output), MODEL_FALLBACK_CHARS);
  }
}
