import type { SourceDocument } from "../../../../core/evidence/index.js";
import { isSourceUrlAllowed } from "../../../../core/scope/index.js";
import type { ResearchScope } from "../../../../core/scope/index.js";
import type { AgentTool } from "../../../../core/tools/index.js";
import { WebFetchInputError } from "../../shared/errors.js";
import { createSourceDocument } from "../../shared/source.js";
import {
  FetchAllProvidersFailedError,
  type FetchAttemptFailure,
} from "../routing/index.js";
import type { FetchProviderRegistry } from "../registry.js";
import type { FetchedPage } from "../types.js";

const DEFAULT_MAX_CHARS = 12_000;
const HARD_MAX_CHARS = 50_000;

export interface WebFetchToolOptions {
  readonly registry: FetchProviderRegistry;
  readonly scope: ResearchScope;
  readonly providerId?: string;
  readonly defaultMaxChars?: number;
  readonly now?: () => Date;
}

export interface WebFetchToolSuccess {
  readonly ok: true;
  readonly providerId: string;
  readonly url: string;
  readonly title: string;
  readonly content: string;
  readonly source: SourceDocument;
  readonly truncated: boolean;
  readonly totalCharacters: number;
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

function characters(value: string): string[] {
  return [...value];
}

export function createWebFetchTool(
  options: WebFetchToolOptions,
): AgentTool {
  return {
    name: "web-fetch",
    description:
      "抓取一个已知公开网页，返回标题、Markdown 正文和可追踪来源。",
    category: "retrieval",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "要抓取的 HTTP/HTTPS 公开网页地址",
        },
        maxChars: {
          type: "integer",
          minimum: 1,
          maximum: HARD_MAX_CHARS,
          description: "返回给模型的最大正文字符数",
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
      const provider =
        options.providerId === undefined
          ? options.registry.getDefault()
          : options.registry.get(options.providerId);
      let page: FetchedPage;

      try {
        page = await provider.fetch({ url }, context?.signal);
      } catch (error) {
        if (context?.signal?.aborted === true) {
          throw error;
        }
        const attempts =
          error instanceof FetchAllProvidersFailedError
            ? error.attempts
            : [
                {
                  providerId: provider.id,
                  error: error instanceof Error ? error.message : String(error),
                },
              ];
        return {
          ok: false,
          url,
          error: error instanceof Error ? error.message : String(error),
          attempts,
          suggestion:
            "改用搜索结果中的其他 URL，或在确认无法读取正文时使用现有摘要。",
        } satisfies WebFetchToolFailure;
      }

      const retrievedAt = (options.now?.() ?? new Date()).toISOString();
      const fullSource = createSourceDocument({
        providerId: page.providerId,
        url: page.url,
        title: page.title,
        text: page.content,
        retrievedAt,
      });
      const allCharacters = characters(page.content);
      const truncated = allCharacters.length > maxChars;
      const content = truncated
        ? allCharacters.slice(0, maxChars).join("")
        : page.content;

      return {
        ok: true,
        providerId: page.providerId,
        url: page.url,
        title: page.title,
        content,
        source: { ...fullSource, text: content },
        truncated,
        totalCharacters: allCharacters.length,
      } satisfies WebFetchToolSuccess;
    },
  };
}
