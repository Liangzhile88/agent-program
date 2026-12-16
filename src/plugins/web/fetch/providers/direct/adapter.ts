import { WebFetchInputError } from "../../../shared/errors.js";
import type {
  FetchCapabilities,
  FetchProvider,
  FetchRequest,
  FetchedPage,
} from "../../types.js";
import type { DirectFetchClient } from "./client.js";
import { mapDirectFetchResponse } from "./mapper.js";
import { safeFetchUrl } from "./url.js";

const CAPABILITIES: FetchCapabilities = {
  maxUrlLength: 8192,
  returnsMarkdown: true,
};

export interface DirectFetchProvider extends FetchProvider {
  readonly id: "direct";
}

function validateUrl(value: string): string {
  const url = value.trim();

  if (url.length === 0 || url.length > CAPABILITIES.maxUrlLength) {
    throw new WebFetchInputError("URL 长度无效。");
  }

  const result = safeFetchUrl(url);

  if (!result.ok) {
    throw new WebFetchInputError(result.reason);
  }

  return result.url.href;
}

export function createDirectFetchProvider(
  client: DirectFetchClient,
): DirectFetchProvider {
  return {
    id: "direct",
    label: "Direct Fetch",
    capabilities: CAPABILITIES,
    fetch: async (
      request: FetchRequest,
      signal?: AbortSignal,
    ): Promise<FetchedPage> => {
      const url = validateUrl(request.url);
      const response = await client.fetch(url, signal);
      return mapDirectFetchResponse(url, response);
    },
  };
}
