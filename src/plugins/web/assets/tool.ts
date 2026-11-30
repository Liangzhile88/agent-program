import { isSourceUrlAllowed } from "../../../core/scope/index.js";
import type { ResearchScope } from "../../../core/scope/index.js";
import type { AgentTool } from "../../../core/tools/index.js";
import { mapWithConcurrency } from "../../../utils/concurrency.js";
import { extractImageCandidates } from "./extractor.js";
import { listGitHubImages, parseGitHubAssetUrl } from "./github.js";
import type { WebAssetsResult } from "./types.js";
import { validateImageUrl } from "./validator.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface WebAssetsToolOptions {
  readonly scope: ResearchScope;
  readonly fetchImpl?: FetchLike;
  readonly timeoutMs?: number;
  readonly maxAssets?: number;
}

const IMAGE_URL = /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#].*)?$/iu;

export function createWebAssetsTool(
  options: WebAssetsToolOptions,
): AgentTool {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxAssets = options.maxAssets ?? 50;

  return {
    name: "web-assets",
    description:
      "从网页、GitHub 仓库/目录或图片 URL 中发现并验证可直接打开的图片链接。",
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
      const sourceUrl = typeof input.url === "string" ? input.url.trim() : "";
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
            headers: { Accept: "text/html,application/xhtml+xml" },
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
          candidates = extractImageCandidates(
            await response.text(),
            response.url || sourceUrl,
          );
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
      const images = validated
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

      return {
        ok: true,
        sourceUrl,
        images,
        skipped,
      } satisfies WebAssetsResult;
    },
  };
}
