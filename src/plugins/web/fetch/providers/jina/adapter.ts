import { WebFetchInputError } from "../../../shared/errors.js";
import type {
  FetchCapabilities,
  FetchProvider,
  FetchRequest,
  FetchedPage,
} from "../../types.js";
import type { JinaFetchClient } from "./client.js";
import { mapJinaFetchResponse } from "./mapper.js";

const CAPABILITIES: FetchCapabilities = {
  maxUrlLength: 8192,
  returnsMarkdown: true,
};

export interface JinaFetchProvider extends FetchProvider {
  readonly id: "jina";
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

export function createJinaFetchProvider(
  client: JinaFetchClient,
): JinaFetchProvider {
  return {
    id: "jina",
    label: "Jina Reader",
    capabilities: CAPABILITIES,
    fetch: async (
      request: FetchRequest,
      signal?: AbortSignal,
    ): Promise<FetchedPage> => {
      const url = validateUrl(request.url);
      const response = await client.fetch(url, signal);
      return mapJinaFetchResponse(url, response);
    },
  };
}
