import type { AgentTool } from "../../../core/tools/index.js";
import type {
  ImageSearchHit,
  ImageSearchProvider,
} from "./types.js";

export interface WebImageSearchResult {
  readonly ok: boolean;
  readonly query: string;
  readonly images: readonly ImageSearchHit[];
  readonly attempts: readonly {
    readonly providerId: string;
    readonly error: string;
  }[];
}

export function createWebImageSearchTool(
  providers: readonly ImageSearchProvider[],
): AgentTool {
  return {
    name: "web-image-search",
    description:
      "根据关键词搜索互联网图片，返回可直接打开的图片 URL 和来源页面。",
    category: "search",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 20 },
      },
      required: ["query"],
      additionalProperties: false,
    },
    execute: async (input, context) => {
      const query = typeof input.query === "string" ? input.query.trim() : "";
      if (query.length === 0) throw new Error("web-image-search 需要 query。");
      const limit =
        typeof input.limit === "number"
          ? Math.max(1, Math.min(input.limit, 20))
          : 5;
      const attempts: { providerId: string; error: string }[] = [];

      for (const provider of providers.slice(0, 2)) {
        try {
          const images = await provider.search(
            { query, limit },
            context?.signal,
          );
          if (images.length > 0) {
            return {
              ok: true,
              query,
              images: images.slice(0, limit),
              attempts,
            } satisfies WebImageSearchResult;
          }
        } catch (error) {
          if (context?.signal?.aborted === true) throw error;
          attempts.push({
            providerId: provider.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      return {
        ok: false,
        query,
        images: [],
        attempts,
      } satisfies WebImageSearchResult;
    },
  };
}
