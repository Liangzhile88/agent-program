import { WebSearchInputError } from "../../../shared/errors.js";
import { compileSearchQuery } from "../../../shared/query.js";
import type {
  SearchCapabilities,
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../../types.js";
import type { DeepSeekSearchClient } from "./client.js";
import { mapDeepSeekSearchResponse } from "./mapper.js";

const CAPABILITIES: SearchCapabilities = {
  searchTypes: ["web"],
  supportsContent: true,
  supportsDateFilter: true,
  supportsSiteFilter: true,
  supportsLanguageFilter: true,
  minLimit: 1,
  maxLimit: 50,
};

export interface DeepSeekSearchProvider extends SearchProvider {
  readonly id: "deepseek";
}

function validateLength(
  value: string | undefined,
  label: string,
): void {
  if (value !== undefined && [...value].length > 128) {
    throw new WebSearchInputError(`${label}不能超过 128 个字符。`);
  }
}

export function createDeepSeekSearchProvider(
  client: DeepSeekSearchClient,
): DeepSeekSearchProvider {
  return {
    id: "deepseek",
    label: "DeepSeek Search",
    capabilities: CAPABILITIES,
    search: async (
      request: SearchRequest,
      signal?: AbortSignal,
    ): Promise<SearchResponse> => {
      if (request.searchType !== "web") {
        throw new WebSearchInputError(
          `DeepSeek Search 不支持 ${request.searchType} 搜索。`,
        );
      }

      if (
        !Number.isInteger(request.limit) ||
        request.limit < CAPABILITIES.minLimit ||
        request.limit > CAPABILITIES.maxLimit
      ) {
        throw new WebSearchInputError(
          `搜索条数必须在 ${CAPABILITIES.minLimit} 到 ${CAPABILITIES.maxLimit} 之间。`,
        );
      }

      validateLength(request.originalQuestion, "原始问题");
      const query = compileSearchQuery(request);
      const response = await client.search(
        {
          query,
          count: request.limit,
          need_content: request.needContent,
          ...(request.originalQuestion === undefined
            ? {}
            : { ori_question: request.originalQuestion }),
          ...(request.localization === undefined
            ? {}
            : { localization: request.localization }),
        },
        signal,
      );
      const results = mapDeepSeekSearchResponse(response);

      return {
        providerId: "deepseek",
        query: request.query,
        results,
        billable: results.length > 0,
      };
    },
  };
}
