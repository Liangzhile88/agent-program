import { postJson } from "../shared/http.js";
import { loadTavilySearchConfig, type TavilySearchConfigOptions } from "../search/providers/tavily/config.js";
import type {
  ImageSearchHit,
  ImageSearchProvider,
  ImageSearchRequest,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

interface TavilyImageResponse {
  readonly images?: readonly {
    readonly url?: string;
    readonly description?: string;
  }[];
}

export interface TavilyImageProvider extends ImageSearchProvider {
  readonly id: "tavily";
}

export function createTavilyImageProvider(
  options: TavilySearchConfigOptions = {},
  fetchImpl?: FetchLike,
): TavilyImageProvider {
  const config = loadTavilySearchConfig(options);

  return {
    id: "tavily",
    label: "Tavily Images",
    search: async (
      request: ImageSearchRequest,
      signal?: AbortSignal,
    ): Promise<readonly ImageSearchHit[]> => {
      const response = await postJson<TavilyImageResponse>({
        url: config.searchEndpoint,
        providerId: "tavily",
        apiKey: config.apiKey,
        body: {
          query: request.query,
          search_depth: config.searchDepth,
          max_results: request.limit,
          include_images: true,
          include_image_descriptions: true,
        },
        timeoutMs: config.timeoutMs,
        ...(signal === undefined ? {} : { signal }),
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
      });

      return (response.images ?? []).flatMap((result) => {
        const imageUrl = result.url?.trim();
        if (imageUrl === undefined || imageUrl.length === 0) return [];
        return [
          {
            providerId: "tavily",
            imageUrl,
            thumbnailUrl: null,
            pageUrl: null,
            title: result.description?.trim() ?? "",
            width: null,
            height: null,
          },
        ];
      });
    },
  };
}
