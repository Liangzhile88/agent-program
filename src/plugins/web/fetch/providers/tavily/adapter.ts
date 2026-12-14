import {
  WebFetchInputError,
  WebFetchProviderError,
} from "../../../shared/errors.js";
import type {
  FetchCapabilities,
  FetchProvider,
  FetchRequest,
  FetchedPage,
} from "../../types.js";
import type { TavilyFetchClient } from "./client.js";
import type { TavilyExtractDepth } from "./config.js";
import { mapTavilyExtractResponse } from "./mapper.js";

const CAPABILITIES: FetchCapabilities = {
  maxUrlLength: 8192,
  returnsMarkdown: true,
};

export interface TavilyFetchProvider extends FetchProvider {
  readonly id: "tavily";
}

function validateUrl(value: string): string {
  const url = value.trim();

  if (url.length === 0 || url.length > CAPABILITIES.maxUrlLength) {
    throw new WebFetchInputError("URL 长度无效。");
  }

  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch (error) {
    throw new WebFetchInputError(`URL 无效：${url}`, { cause: error });
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new WebFetchInputError("URL 必须使用 http 或 https。");
  }

  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new WebFetchInputError("URL 不能包含用户名或密码。");
  }

  return parsed.href;
}

export function createTavilyFetchProvider(
  client: TavilyFetchClient,
  extractDepth: TavilyExtractDepth,
): TavilyFetchProvider {
  return {
    id: "tavily",
    label: "Tavily Extract",
    capabilities: CAPABILITIES,
    fetch: async (
      request: FetchRequest,
      signal?: AbortSignal,
    ): Promise<FetchedPage> => {
      const url = validateUrl(request.url);
      const extract = async (
        depth: TavilyExtractDepth,
      ): Promise<FetchedPage> => {
        const response = await client.extract(
          {
            urls: [url],
            extract_depth: depth,
            format: "markdown",
            include_published_date: true,
            include_usage: true,
          },
          signal,
        );
        return mapTavilyExtractResponse(url, response);
      };

      try {
        return await extract(extractDepth);
      } catch (error) {
        if (
          extractDepth === "basic" &&
          error instanceof WebFetchProviderError &&
          error.code === "empty_content" &&
          signal?.aborted !== true
        ) {
          return extract("advanced");
        }

        throw error;
      }
    },
  };
}
