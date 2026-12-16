import type { SourceDocument } from "../../../../core/evidence/index.js";
import { isSourceUrlAllowed } from "../../../../core/scope/index.js";
import type { ResearchScope } from "../../../../core/scope/index.js";
import type { AgentTool } from "../../../../core/tools/index.js";
import {
  WebFetchInputError,
  WebProviderError,
} from "../../shared/errors.js";
import {
  emitWebDiagnostic,
  type WebDiagnosticHandler,
} from "../../shared/diagnostics.js";
import { createSourceDocument } from "../../shared/source.js";
import {
  FetchAllProvidersFailedError,
  type FetchAttemptFailure,
} from "../routing/index.js";
import type { FetchProviderRegistry } from "../registry.js";
import type { FetchProvider, FetchedPage } from "../types.js";

const DEFAULT_MAX_CHARS = 12_000;
const HARD_MAX_CHARS = 50_000;
const DEFAULT_MAX_CACHE_ENTRIES = 32;
const DEFAULT_CACHE_TTL_MS = 10 * 60_000;
const DEFAULT_MAX_RETRIES = 1;
const DEFAULT_RETRY_DELAY_MS = 500;

interface CachedPage {
  readonly page: FetchedPage;
  readonly fetchedAtMs: number;
  readonly retrievedAt: string;
}

export interface WebFetchToolOptions {
  readonly registry: FetchProviderRegistry;
  readonly scope: ResearchScope;
  readonly providerId?: string;
  readonly defaultMaxChars?: number;
  readonly now?: () => Date;
  readonly maxCacheEntries?: number;
  readonly cacheTtlMs?: number;
  readonly maxRetries?: number;
  readonly retryDelayMs?: number;
  readonly onDiagnostic?: WebDiagnosticHandler;
}

export interface WebFetchToolSuccess {
  readonly ok: true;
  readonly providerId: string;
  readonly url: string;
  readonly title: string;
  readonly content: string;
  readonly source: SourceDocument;
  readonly offset: number;
  readonly nextOffset: number | null;
  readonly cached: boolean;
  readonly truncated: boolean;
  readonly totalCharacters: number;
  readonly publishedAt: string | null;
}

export interface WebFetchToolFailure {
  readonly ok: false;
  readonly url: string;
  readonly error: string;
  readonly attempts: readonly FetchAttemptFailure[];
  readonly suggestion: string;
}

export type WebFetchToolResult =
  | WebFetchToolSuccess
  | WebFetchToolFailure;

function parseMaxChars(
  value: unknown,
  defaultMaxChars: number,
): number {
  if (value === undefined) {
    return defaultMaxChars;
  }

  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > HARD_MAX_CHARS
  ) {
    throw new WebFetchInputError(
      `maxChars 必须是 1 到 ${HARD_MAX_CHARS} 之间的整数。`,
    );
  }

  return value;
}

function parseOffset(value: unknown): number {
  if (value === undefined) {
    return 0;
  }

  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0
  ) {
    throw new WebFetchInputError("offset 必须是大于等于 0 的整数。");
  }

  return value;
}

function characters(value: string): string[] {
  return [...value];
}

function cacheKey(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.href;
  } catch {
    return url;
  }
}

function nonNegativeInteger(
  value: number | undefined,
  fallback: number,
): number {
  return value !== undefined && Number.isInteger(value) && value >= 0
    ? value
    : fallback;
}

function positiveInteger(
  value: number | undefined,
  fallback: number,
): number {
  return value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

function abortError(signal?: AbortSignal): Error {
  return signal?.reason instanceof Error
    ? signal.reason
    : new Error("请求已取消。");
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(abortError(signal));
      return;
    }

    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = (): void => {
      cleanup();
      reject(abortError(signal));
    };
    const cleanup = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function isRetryable(error: unknown): boolean {
  if (error instanceof WebProviderError) {
    return error.retryable;
  }

  if (error instanceof FetchAllProvidersFailedError) {
    return (
      error.attempts.length === 1 &&
      error.attempts.every((attempt) => attempt.retryable === true)
    );
  }

  return false;
}

async function fetchPage(
  provider: FetchProvider,
  url: string,
  signal: AbortSignal | undefined,
  maxRetries: number,
  retryDelayMs: number,
): Promise<FetchedPage> {
  let retries = 0;

  for (;;) {
    try {
      return await provider.fetch({ url }, signal);
    } catch (error) {
      if (
        signal?.aborted === true ||
        retries >= maxRetries ||
        !isRetryable(error)
      ) {
        throw error;
      }

      retries += 1;
      await delay(retryDelayMs * retries, signal);
    }
  }
}

function failureAttempts(
  error: unknown,
  providerId: string,
): readonly FetchAttemptFailure[] {
  if (error instanceof FetchAllProvidersFailedError) {
    return error.attempts;
  }

  if (error instanceof WebProviderError) {
    return [
      {
        providerId: error.providerId || providerId,
        error: error.message,
        status: error.status,
        code: error.code,
        retryable: error.retryable,
      },
    ];
  }

  return [
    {
      providerId,
      error: error instanceof Error ? error.message : String(error),
    },
  ];
}

function suggestionForFailure(
  attempts: readonly FetchAttemptFailure[],
): string {
  if (
    attempts.some(
      (attempt) => attempt.status === 404 || attempt.status === 410,
    )
  ) {
    return "页面可能已失效或改版，建议用 web-search 重新查找该主题的最新 URL。";
  }

  if (
    attempts.some(
      (attempt) => attempt.status === 401 || attempt.status === 403,
    )
  ) {
    return "站点可能需要登录或有反爬限制，建议改用搜索结果摘要或其他公开来源。";
  }

  if (attempts.some((attempt) => attempt.retryable === true)) {
    return "抓取遇到临时网络或限流问题，可重试一次，或改用搜索结果中的其他 URL。";
  }

  return "改用搜索结果中的其他 URL，或在确认无法读取正文时使用现有摘要。";
}

export function createWebFetchTool(
  options: WebFetchToolOptions,
): AgentTool {
  const cache = new Map<string, CachedPage>();
  const maxCacheEntries = positiveInteger(
    options.maxCacheEntries,
    DEFAULT_MAX_CACHE_ENTRIES,
  );
  const cacheTtlMs = nonNegativeInteger(
    options.cacheTtlMs,
    DEFAULT_CACHE_TTL_MS,
  );
  const maxRetries = nonNegativeInteger(
    options.maxRetries,
    DEFAULT_MAX_RETRIES,
  );
  const retryDelayMs = nonNegativeInteger(
    options.retryDelayMs,
    DEFAULT_RETRY_DELAY_MS,
  );

  return {
    name: "web-fetch",
    description:
      "抓取一个已知公开网页，返回标题、Markdown 正文和可追踪来源。长页面可用 offset 继续读取：返回的 nextOffset 非空时表示后面还有正文；同一会话内重复抓取同一 URL 会命中缓存。",
    category: "retrieval",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "要抓取的 HTTP/HTTPS 公开网页地址",
        },
        offset: {
          type: "integer",
          minimum: 0,
          description:
            "从正文第几个字符开始返回，用于分段读取长页面（默认 0）",
        },
        maxChars: {
          type: "integer",
          minimum: 1,
          maximum: HARD_MAX_CHARS,
          description:
            "本次返回给模型的最大正文字符数（默认 12000，最大 50000）",
        },
      },
      required: ["url"],
      additionalProperties: false,
    },
    execute: async (input, context) => {
      if (typeof input.url !== "string" || input.url.trim().length === 0) {
        throw new WebFetchInputError("web-fetch 需要非空 url。");
      }

      const url = input.url.trim();

      if (!isSourceUrlAllowed(options.scope, url)) {
        throw new WebFetchInputError("该 URL 不在允许抓取的来源范围内。");
      }

      const defaultMaxChars = options.defaultMaxChars ?? DEFAULT_MAX_CHARS;

      if (
        !Number.isInteger(defaultMaxChars) ||
        defaultMaxChars < 1 ||
        defaultMaxChars > HARD_MAX_CHARS
      ) {
        throw new WebFetchInputError(
          `默认正文长度必须在 1 到 ${HARD_MAX_CHARS} 之间。`,
        );
      }

      const maxChars = parseMaxChars(input.maxChars, defaultMaxChars);
      const requestedOffset = parseOffset(input.offset);
      const provider =
        options.providerId === undefined
          ? options.registry.getDefault()
          : options.registry.get(options.providerId);
      const key = cacheKey(url);
      const requestedAt = options.now?.() ?? new Date();
      const cached = cache.get(key);
      let page: FetchedPage;
      let retrievedAt: string;
      let cacheHit = false;

      if (
        cached !== undefined &&
        requestedAt.getTime() - cached.fetchedAtMs <= cacheTtlMs
      ) {
        page = cached.page;
        retrievedAt = cached.retrievedAt;
        cacheHit = true;
        emitWebDiagnostic(options.onDiagnostic, {
          type: "web-fetch-cache",
          providerId: page.providerId || provider.id,
          hit: true,
        });
      } else {
        try {
          page = await fetchPage(
            provider,
            url,
            context?.signal,
            maxRetries,
            retryDelayMs,
          );
        } catch (error) {
          if (context?.signal?.aborted === true) {
            throw error;
          }

          const attempts = failureAttempts(error, provider.id);

          return {
            ok: false,
            url,
            error: error instanceof Error ? error.message : String(error),
            attempts,
            suggestion: suggestionForFailure(attempts),
          } satisfies WebFetchToolFailure;
        }

        retrievedAt = requestedAt.toISOString();
        cache.delete(key);
        cache.set(key, {
          page,
          fetchedAtMs: requestedAt.getTime(),
          retrievedAt,
        });
        emitWebDiagnostic(options.onDiagnostic, {
          type: "web-fetch-cache",
          providerId: page.providerId || provider.id,
          hit: false,
        });

        while (cache.size > maxCacheEntries) {
          const oldest = cache.keys().next().value;

          if (oldest === undefined) {
            break;
          }

          cache.delete(oldest);
        }
      }

      const allCharacters = characters(page.content);
      const offset = Math.min(requestedOffset, allCharacters.length);
      const windowCharacters = allCharacters.slice(
        offset,
        offset + maxChars,
      );
      const content = windowCharacters.join("");
      const nextOffset =
        offset + windowCharacters.length < allCharacters.length
          ? offset + windowCharacters.length
          : null;
      const source = createSourceDocument({
        providerId: page.providerId,
        url: page.url,
        title: page.title,
        text: content,
        retrievedAt,
        publishedAt: page.publishedAt ?? null,
      });

      return {
        ok: true,
        providerId: page.providerId,
        url: page.url,
        title: page.title,
        content,
        source,
        offset,
        nextOffset,
        cached: cacheHit,
        truncated: nextOffset !== null,
        totalCharacters: allCharacters.length,
        publishedAt: page.publishedAt ?? null,
      } satisfies WebFetchToolSuccess;
    },
  };
}
