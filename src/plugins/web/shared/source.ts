import { createHash } from "node:crypto";

import type { SourceDocument } from "../../../core/evidence/index.js";
import type { SearchHit } from "../search/types.js";

function contentHash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export interface CreateSourceDocumentOptions {
  readonly providerId: string;
  readonly url: string;
  readonly title: string;
  readonly text: string;
  readonly retrievedAt: string;
  readonly publishedAt?: string | null;
}

export function createSourceDocument(
  options: CreateSourceDocumentOptions,
): SourceDocument {
  const idHash = contentHash(`${options.providerId}\n${options.url}`);
  return {
    id: `src_${idHash.slice(0, 20)}`,
    url: options.url,
    title: options.title,
    retrievedAt: options.retrievedAt,
    publishedAt: options.publishedAt ?? null,
    contentHash: contentHash(options.text),
    text: options.text,
  };
}

export function searchHitToSource(
  hit: SearchHit,
  retrievedAt: string,
): SourceDocument {
  const text = hit.content || hit.summary || hit.snippet || hit.title;
  return createSourceDocument({
    providerId: hit.providerId,
    url: hit.url,
    title: hit.title,
    text,
    retrievedAt,
    publishedAt: hit.publishedAt,
  });
}
