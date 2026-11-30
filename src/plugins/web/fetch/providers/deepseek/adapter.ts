import { WebFetchInputError } from "../../../shared/errors.js";
import type {
  FetchCapabilities,
  FetchProvider,
  FetchRequest,
  FetchedPage,
} from "../../types.js";
import type { DeepSeekFetchClient } from "./client.js";
import { mapDeepSeekFetchResponse } from "./mapper.js";

const CAPABILITIES: FetchCapabilities = {
  maxUrlLength: 8192,
  returnsMarkdown: true,
};

export interface DeepSeekFetchProvider extends FetchProvider {
  readonly id: "deepseek";
}

function validateUrl(value: string): string {
  const url = value.trim();

  if (url.length === 0 || url.length > CAPABILITIES.maxUrlLength) {
    throw new WebFetchInputError(
      `URL 长度必须在 1 到 ${CAPABILITIES.maxUrlLength} 之间。`,
    );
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

export function createDeepSeekFetchProvider(
  client: DeepSeekFetchClient,
): DeepSeekFetchProvider {
  return {
    id: "deepseek",
    label: "DeepSeek Fetch",
    capabilities: CAPABILITIES,
    fetch: async (
      request: FetchRequest,
      signal?: AbortSignal,
    ): Promise<FetchedPage> => {
      const url = validateUrl(request.url);
      const response = await client.fetch({ url }, signal);
      return mapDeepSeekFetchResponse(url, response);
    },
  };
}
