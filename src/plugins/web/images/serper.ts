import { postJson } from "../shared/http.js";
import { loadSerperSearchConfig, type SerperSearchConfigOptions } from "../search/providers/serper/config.js";
import type {
  ImageSearchHit,
  ImageSearchProvider,
  ImageSearchRequest,
} from "./types.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

interface SerperImageResult {
  readonly title?: string;
  readonly imageUrl?: string;
  readonly thumbnailUrl?: string;
  readonly link?: string;
  readonly imageWidth?: number;
  readonly imageHeight?: number;
}

interface SerperImageResponse {
  readonly images?: readonly SerperImageResult[];
}

export interface SerperImageProvider extends ImageSearchProvider {
  readonly id: "serper";
}

export function createSerperImageProvider(
  options: SerperSearchConfigOptions = {},
  fetchImpl?: FetchLike,
): SerperImageProvider {
  const config = loadSerperSearchConfig(options);
  const endpoint = config.searchEndpoint.replace(/\/search$/u, "/images");

  return {
    id: "serper",
    label: "Serper Images",
    search: async (
      request: ImageSearchRequest,
      signal?: AbortSignal,
    ): Promise<readonly ImageSearchHit[]> => {
      const response = await postJson<SerperImageResponse>({
        url: endpoint,
        providerId: "serper",
        headers: { "X-API-KEY": config.apiKey },
        body: {
          q: request.query,
          num: request.limit,
          gl: config.country,
          hl: config.language,
        },
        timeoutMs: config.timeoutMs,
        ...(signal === undefined ? {} : { signal }),
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
      });

      return (response.images ?? []).flatMap((result) => {
        const imageUrl = result.imageUrl?.trim();
        if (imageUrl === undefined || imageUrl.length === 0) return [];
        return [
          {
            providerId: "serper",
            imageUrl,
            thumbnailUrl: result.thumbnailUrl ?? null,
            pageUrl: result.link ?? null,
            title: result.title?.trim() ?? "",
            width: result.imageWidth ?? null,
            height: result.imageHeight ?? null,
          },
        ];
      });
    },
  };
}
