import { isSourceUrlAllowed } from "../../../core/scope/index.js";
import type { ResearchScope } from "../../../core/scope/index.js";
import type { AgentTool } from "../../../core/tools/index.js";
import { mapWithConcurrency } from "../../../utils/concurrency.js";
import { readResponseBytesWithLimit } from "../../../utils/http-body.js";
import { extractImageCandidates } from "./extractor.js";
import { listGitHubImages, parseGitHubAssetUrl } from "./github.js";
import { detectImageExtension } from "./ocr.js";
import type { WebAssetsResult } from "./types.js";
import { validateImageUrl } from "./validator.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export type ImageTextRecognizer = (
  bytes: Uint8Array,
) => Promise<string | null>;

export interface WebAssetsToolOptions {
  readonly scope: ResearchScope;
  readonly fetchImpl?: FetchLike;
  readonly timeoutMs?: number;
  readonly maxAssets?: number;
  readonly recognizeImageText?: ImageTextRecognizer;
  readonly maxOcrAssets?: number;
  readonly maxOcrImageBytes?: number;
}

const IMAGE_URL = /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#].*)?$/iu;
const TEXT_FILE_URL =
  /\.(?:csv|tsv|json|jsonl|ndjson|txt|md|markdown|xml|ya?ml)(?:[?#].*)?$/iu;
const TEXT_CONTENT_TYPE =
  /^(?:text\/|application\/(?:json|xml|csv|x-ndjson|ndjson|ya?ml|.*\+json|.*\+xml))/iu;
const DEFAULT_MAX_OCR_ASSETS = 3;
const DEFAULT_MAX_OCR_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_ATTACHMENT_TEXT_BYTES = 1024 * 1024;
const MAX_ATTACHMENT_TEXT_CHARS = 20_000;
const BINARY_MAGIC: readonly (readonly number[])[] = [
  [0x25, 0x50, 0x44, 0x46, 0x2d],
  [0x50, 0x4b, 0x03, 0x04],
  [0x1f, 0x8b],
  [0x52, 0x61, 0x72, 0x21],
  [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c],
];

function hasBinaryMagic(bytes: Uint8Array): boolean {
  return BINARY_MAGIC.some((signature) =>
    signature.every((value, index) => bytes[index] === value),
  );
}

function looksLikeText(text: string): boolean {
  if (/^\s*<(?:!doctype|html|head|body)\b/iu.test(text)) {
    return false;
  }
  const sample = [...text.slice(0, 4096)];
  if (sample.length === 0) return false;
  let control = 0;
  let replacement = 0;
  for (const character of sample) {
    if (character === "�") {
      replacement += 1;
      continue;
    }
    const code = character.codePointAt(0) ?? 0;
    if (
      code < 0x20 &&
      character !== "\n" &&
      character !== "\r" &&
      character !== "\t"
    ) {
      control += 1;
    }
  }
  return (
    control / sample.length < 0.01 &&
    replacement / sample.length < 0.005
  );
}

function decodeTextAttachment(
  contentType: string,
  url: string,
  bytes: Uint8Array,
): string | undefined {
  const declared =
    TEXT_CONTENT_TYPE.test(contentType) || TEXT_FILE_URL.test(url);
  const probe = bytes.subarray(0, Math.min(bytes.byteLength, 4096));
  if (probe.includes(0) || hasBinaryMagic(bytes)) return undefined;
  const text = new TextDecoder()
    .decode(
      bytes.subarray(
        0,
        Math.min(bytes.byteLength, MAX_ATTACHMENT_TEXT_BYTES),
      ),
    )
    .replace(/^﻿/u, "")
    .trim();
  if (text.length === 0) return undefined;
  if (!declared && !looksLikeText(text)) return undefined;
  return text.length > MAX_ATTACHMENT_TEXT_CHARS
    ? text.slice(0, MAX_ATTACHMENT_TEXT_CHARS)
    : text;
}

export function createWebAssetsTool(
  options: WebAssetsToolOptions,
): AgentTool {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxAssets = options.maxAssets ?? 50;
  const maxOcrAssets = options.maxOcrAssets ?? DEFAULT_MAX_OCR_ASSETS;
  const maxOcrImageBytes =
    options.maxOcrImageBytes ?? DEFAULT_MAX_OCR_IMAGE_BYTES;

  const fetchImageBytes = async (
    url: string,
    outerSignal?: AbortSignal,
  ): Promise<Uint8Array | null> => {
    try {
      const response = await fetchImpl(url, {
        headers: {
          Accept: "image/*",
        },
        redirect: "follow",
        signal:
          outerSignal === undefined
            ? AbortSignal.timeout(timeoutMs)
            : AbortSignal.any([
                outerSignal,
                AbortSignal.timeout(timeoutMs),
              ]),
      });
      if (!response.ok) return null;
      const bytes = await readResponseBytesWithLimit(
        response,
        maxOcrImageBytes,
      );
      if (bytes === null || bytes.byteLength === 0) return null;
      return bytes;
    } catch {
      return null;
    }
  };

  return {
    name: "web-assets",
    description:
      "从网页、GitHub 仓库/目录、图片或文本附件 URL 中发现并验证可直接打开的图片链接；图片自动识别文字并返回 ocrText，CSV/JSON/TXT 等文本附件返回 text。若图片已随消息直接提供且可直接观察，无需先调用本工具，只有需要提取图中文字或读取附件内容时才调用。",
    category: "retrieval",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string" },
        maxAssets: { type: "integer", minimum: 1, maximum: 200 },
      },
      required: ["url"],
      additionalProperties: false,
    },
    execute: async (input, context) => {
      const rawUrl =
        typeof input.url === "string" ? input.url.trim() : "";
      const markdownUrl =
        /!?\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/u.exec(rawUrl)?.[1];
      const sourceUrl = (
        markdownUrl ?? rawUrl
      ).replace(/^<|>$/gu, "");
      if (sourceUrl.length === 0) {
        throw new Error("web-assets 需要非空 url。");
      }
      if (!isSourceUrlAllowed(options.scope, sourceUrl)) {
        throw new Error("该 URL 不在允许的资产来源范围内。");
      }

      const limit =
        typeof input.maxAssets === "number"
          ? Math.max(1, Math.min(input.maxAssets, 200))
          : maxAssets;
      let candidates: {
        url: string;
        alt: string;
        githubContentType?: string;
      }[];
      let attachmentText: string | undefined;
      let githubAssets = false;

      try {
        const github = parseGitHubAssetUrl(sourceUrl);
        if (github !== null) {
          githubAssets = true;
          candidates = (
            await listGitHubImages(
              github,
              process.env.GITHUB_TOKEN?.trim(),
              context?.signal,
              fetchImpl,
            )
          ).map((candidate) => ({
            url: candidate.url,
            alt: candidate.alt,
            githubContentType: candidate.contentType,
          }));
        } else if (IMAGE_URL.test(sourceUrl)) {
          candidates = [{ url: sourceUrl, alt: "" }];
        } else {
          const response = await fetchImpl(sourceUrl, {
            headers: {
              Accept: "text/html,application/xhtml+xml,image/*",
            },
            redirect: "follow",
            signal:
              context?.signal === undefined
                ? AbortSignal.timeout(timeoutMs)
                : AbortSignal.any([
                    context.signal,
                    AbortSignal.timeout(timeoutMs),
                  ]),
          });
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          const contentType = (
            response.headers.get("content-type") ?? ""
          )
            .split(";")[0]
            ?.trim()
            .toLowerCase();
          if (contentType?.startsWith("image/") === true) {
            if (response.body !== null) {
              await response.body.cancel().catch(() => {});
            }
            candidates = [
              { url: response.url || sourceUrl, alt: "" },
            ];
          } else if (
            contentType?.includes("html") === true ||
            contentType?.includes("xml") === true
          ) {
            candidates = extractImageCandidates(
              await response.text(),
              response.url || sourceUrl,
            );
          } else {
            const body = await readResponseBytesWithLimit(
              response,
              maxOcrImageBytes,
            );
            if (body === null) {
              throw new Error("附件内容过大或无法读取。");
            }
            if (detectImageExtension(body) !== null) {
              candidates = [
                { url: response.url || sourceUrl, alt: "" },
              ];
            } else {
              const text = decodeTextAttachment(
                contentType ?? "",
                response.url || sourceUrl,
                body,
              );
              if (text !== undefined) {
                attachmentText = text;
                candidates = [];
              } else {
                candidates = extractImageCandidates(
                  new TextDecoder().decode(body),
                  response.url || sourceUrl,
                );
              }
            }
          }
        }
      } catch (error) {
        return {
          ok: false,
          sourceUrl,
          error: error instanceof Error ? error.message : String(error),
        } satisfies WebAssetsResult;
      }

      const scoped = candidates
        .filter((candidate) =>
          isSourceUrlAllowed(options.scope, candidate.url),
        )
        .slice(0, Math.max(limit * 4, limit));
      let skipped = candidates.length - scoped.length;
      const validated = await mapWithConcurrency(
        scoped,
        4,
        async (candidate) =>
          validateImageUrl(
            candidate.url,
            sourceUrl,
            candidate.alt,
            {
              fetchImpl,
              timeoutMs,
              ...(context?.signal === undefined
                ? {}
                : { signal: context.signal }),
            },
          ),
      );
      let images = validated
        .flatMap((image, index) => {
          if (image !== null) return [image];
          const candidate = scoped[index];
          return githubAssets && candidate?.githubContentType !== undefined
            ? [
                {
                  url: candidate.url,
                  sourceUrl,
                  alt: candidate.alt,
                  contentType: candidate.githubContentType,
                  bytes: null,
                  validation: "github-tree" as const,
                },
              ]
            : [];
        })
        .slice(0, limit);
      skipped += validated.length - images.length;

      const recognizeImageText = options.recognizeImageText;
      if (recognizeImageText !== undefined && images.length > 0) {
        const recognized = await mapWithConcurrency(
          images.slice(0, maxOcrAssets),
          2,
          async (image) => {
            const bytes = await fetchImageBytes(
              image.url,
              context?.signal,
            );
            if (bytes === null) return image;
            const text = await recognizeImageText(bytes);
            return text === null ? image : { ...image, ocrText: text };
          },
        );
        images = [...recognized, ...images.slice(maxOcrAssets)];
      }

      return {
        ok: true,
        sourceUrl,
        images,
        ...(attachmentText === undefined ? {} : { text: attachmentText }),
        skipped,
      } satisfies WebAssetsResult;
    },
  };
}
