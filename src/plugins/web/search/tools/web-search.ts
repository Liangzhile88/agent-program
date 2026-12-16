import type { SourceDocument } from "../../../../core/evidence/index.js";
import { isSourceUrlAllowed } from "../../../../core/scope/index.js";
import type { ResearchScope } from "../../../../core/scope/index.js";
import type { AgentTool } from "../../../../core/tools/index.js";
import { WebSearchInputError } from "../../shared/errors.js";
import { searchHitToSource } from "../../shared/source.js";
import type { SearchProviderRegistry } from "../registry.js";
import type {
  SearchFilters,
  SearchRequest,
  SearchType,
} from "../types.js";

const SEARCH_TYPES: readonly SearchType[] = [
  "web",
  "news",
];

export interface WebSearchToolOptions {
  readonly registry: SearchProviderRegistry;
  readonly scope: ResearchScope;
  readonly providerId?: string;
  readonly defaultLimit?: number;
  readonly maxLimit?: number;
  readonly now?: () => Date;
}

export interface WebSearchResultItem {
  readonly source: SourceDocument;
  readonly snippet: string;
  readonly summary: string;
  readonly siteName: string | null;
  readonly rankScore: number | null;
  readonly authority: number | null;
  readonly hasContent: boolean;
}

export interface WebSearchToolResult {
  readonly providerId: string;
  readonly query: string;
  readonly results: readonly WebSearchResultItem[];
  readonly filteredCount: number;
}

function optionalString(
  value: unknown,
  field: string,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WebSearchInputError(`${field} 必须是字符串。`);
  }

  return value;
}

function optionalStringArray(
  value: unknown,
  field: string,
): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (
    !Array.isArray(value) ||
    !value.every((item) => typeof item === "string")
  ) {
    throw new WebSearchInputError(`${field} 必须是字符串数组。`);
  }

  return value;
}

function parseSearchType(value: unknown): SearchType {
  if (value === undefined) {
    return "web";
  }

  if (
    typeof value !== "string" ||
    !SEARCH_TYPES.includes(value as SearchType)
  ) {
    throw new WebSearchInputError(
      `searchType 必须是 ${SEARCH_TYPES.join("、")} 之一。`,
    );
  }

  return value as SearchType;
}

function parseFilters(value: unknown): SearchFilters | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new WebSearchInputError("filters 必须是对象。");
  }

  const filters = value as Record<string, unknown>;
  const includeDomains = optionalStringArray(
    filters.includeDomains,
    "filters.includeDomains",
  );
  const excludeDomains = optionalStringArray(
    filters.excludeDomains,
    "filters.excludeDomains",
  );
  const excludeTerms = optionalStringArray(
    filters.excludeTerms,
    "filters.excludeTerms",
  );
  const exactPhrases = optionalStringArray(
    filters.exactPhrases,
    "filters.exactPhrases",
  );
  const languages = optionalStringArray(
    filters.languages,
    "filters.languages",
  );
  const publishedAfter = optionalString(
    filters.publishedAfter,
    "filters.publishedAfter",
  );
  const publishedBefore = optionalString(
    filters.publishedBefore,
    "filters.publishedBefore",
  );

  return {
    ...(includeDomains === undefined ? {} : { includeDomains }),
    ...(excludeDomains === undefined ? {} : { excludeDomains }),
    ...(excludeTerms === undefined ? {} : { excludeTerms }),
    ...(exactPhrases === undefined ? {} : { exactPhrases }),
    ...(languages === undefined ? {} : { languages }),
    ...(publishedAfter === undefined ? {} : { publishedAfter }),
    ...(publishedBefore === undefined ? {} : { publishedBefore }),
  };
}

function parseRequest(
  input: Readonly<Record<string, unknown>>,
  defaultLimit: number,
  maxLimit: number,
): SearchRequest {
  const query = optionalString(input.query, "query")?.trim();

  if (query === undefined || query.length === 0) {
    throw new WebSearchInputError("web-search 需要非空 query。");
  }

  const limit =
    input.limit === undefined
      ? defaultLimit
      : typeof input.limit === "number"
        ? input.limit
        : Number.NaN;

  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    throw new WebSearchInputError(
      `limit 必须是 1 到 ${maxLimit} 之间的整数。`,
    );
  }

  const originalQuestion = optionalString(
    input.originalQuestion,
    "originalQuestion",
  );
  const localization = optionalString(
    input.localization,
    "localization",
  );
  const filters = parseFilters(input.filters);

  return {
    query,
    limit,
    needContent: false,
    searchType: parseSearchType(input.searchType),
    ...(originalQuestion === undefined ? {} : { originalQuestion }),
    ...(localization === undefined ? {} : { localization }),
    ...(filters === undefined ? {} : { filters }),
  };
}

function normalizedUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.href;
  } catch {
    return url;
  }
}

export function createWebSearchTool(
  options: WebSearchToolOptions,
): AgentTool {
  const schemaMaxLimit = options.maxLimit ?? 50;
  return {
    name: "web-search",
    description:
      "在允许的公开来源中搜索网页，返回来源 ID、标题、URL、摘要和权威性信息。不返回网页正文；需要正文时对结果 URL 调用 web-fetch。",
    category: "search",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "搜索关键词或问题，最长 128 个字符；用空格分隔关键词，不要用英文双引号包裹整段查询；题目带截止日期时可加入截止日期及 快照/存档/页面历史/历史版本 等关键词",
        },
        originalQuestion: {
          type: "string",
          description: "触发搜索的用户原始问题",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: schemaMaxLimit,
        },
        searchType: {
          type: "string",
          enum: SEARCH_TYPES,
        },
        localization: {
          type: "string",
          description: "结果本地化 IP 地址",
        },
        filters: {
          type: "object",
          properties: {
            includeDomains: {
              type: "array",
              items: { type: "string" },
            },
            excludeDomains: {
              type: "array",
              items: { type: "string" },
            },
            excludeTerms: {
              type: "array",
              items: { type: "string" },
            },
            exactPhrases: {
              type: "array",
              items: { type: "string" },
            },
            languages: {
              type: "array",
              items: { type: "string" },
            },
            publishedAfter: {
              type: "string",
              description: "只返回该日期之后发布的结果（可选）",
            },
            publishedBefore: {
              type: "string",
              description:
                "只返回该日期之前发布的结果（可选）；截止日期题可设为截止日期作为辅助筛选",
            },
          },
          additionalProperties: false,
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    execute: async (input, context) => {
      const provider =
        options.providerId === undefined
          ? options.registry.getDefault()
          : options.registry.get(options.providerId);
      const defaultLimit = options.defaultLimit ?? 5;
      const maxLimit = Math.min(
        options.maxLimit ?? provider.capabilities.maxLimit,
        provider.capabilities.maxLimit,
      );

      if (defaultLimit < 1 || defaultLimit > maxLimit) {
        throw new WebSearchInputError(
          `默认搜索条数必须在 1 到 ${maxLimit} 之间。`,
        );
      }

      const request = parseRequest(input, defaultLimit, maxLimit);

      if (!provider.capabilities.searchTypes.includes(request.searchType)) {
        throw new WebSearchInputError(
          `${provider.label} 不支持 ${request.searchType} 搜索。`,
        );
      }

      const response = await provider.search(request, context?.signal);
      const retrievedAt = (options.now?.() ?? new Date()).toISOString();
      const seen = new Set<string>();
      const results: WebSearchResultItem[] = [];
      let filteredCount = 0;

      for (const hit of response.results) {
        if (!isSourceUrlAllowed(options.scope, hit.url)) {
          filteredCount += 1;
          continue;
        }

        const url = normalizedUrl(hit.url);

        if (seen.has(url)) {
          filteredCount += 1;
          continue;
        }

        seen.add(url);
        results.push({
          source: searchHitToSource({ ...hit, url }, retrievedAt),
          snippet: hit.snippet,
          summary: hit.summary,
          siteName: hit.siteName,
          rankScore: hit.rankScore,
          authority: hit.authority,
          hasContent: hit.content !== null,
        });
      }

      return {
        providerId: response.providerId,
        query: request.query,
        results,
        filteredCount,
      } satisfies WebSearchToolResult;
    },
  };
}
