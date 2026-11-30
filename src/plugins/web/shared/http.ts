import {
  WebFetchProviderError,
  WebProviderError,
  WebSearchProviderError,
} from "./errors.js";

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface PostJsonOptions {
  readonly url: string;
  readonly providerId: string;
  readonly apiKey?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body: object;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
  readonly fetchImpl?: FetchLike;
  readonly operation?: "search" | "fetch";
}

interface ErrorBody {
  readonly error?: {
    readonly message?: string;
    readonly code?: string;
  };
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function combineSignals(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return externalSignal === undefined
    ? timeoutSignal
    : AbortSignal.any([externalSignal, timeoutSignal]);
}

async function readProviderError(
  response: Response,
  providerId: string,
  operation: "search" | "fetch",
): Promise<WebProviderError> {
  const text = await response.text();
  let message = `HTTP ${response.status}`;
  let code: string | undefined;

  try {
    const parsed = JSON.parse(text) as ErrorBody;
    message = parsed.error?.message ?? message;
    code = parsed.error?.code;
  } catch {
    if (text.length > 0) {
      message = `HTTP ${response.status}: ${text.slice(0, 300)}`;
    }
  }

  const errorOptions = {
    status: response.status,
    ...(code === undefined ? {} : { code }),
    retryable: isRetryableStatus(response.status),
  };
  return operation === "fetch"
    ? new WebFetchProviderError(providerId, message, errorOptions)
    : new WebSearchProviderError(providerId, message, errorOptions);
}

export async function postJson<T>(
  options: PostJsonOptions,
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const operation = options.operation ?? "search";
  let response: Response;

  try {
    response = await fetchImpl(options.url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        ...(options.apiKey === undefined
          ? {}
          : { Authorization: `Bearer ${options.apiKey}` }),
        "Content-Type": "application/json",
        ...options.headers,
      },
      body: JSON.stringify(options.body),
      signal: combineSignals(options.signal, options.timeoutMs),
    });
  } catch (error) {
    if (options.signal?.aborted === true) {
      throw error;
    }

    const timedOut =
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "TimeoutError");
    const message =
      operation === "fetch"
        ? timedOut
          ? "网页抓取请求超时。"
          : "网页抓取请求失败。"
        : timedOut
          ? "搜索请求超时。"
          : "搜索请求失败。";
    const errorOptions = { retryable: true, cause: error };
    throw operation === "fetch"
      ? new WebFetchProviderError(options.providerId, message, errorOptions)
      : new WebSearchProviderError(options.providerId, message, errorOptions);
  }

  if (!response.ok) {
    throw await readProviderError(
      response,
      options.providerId,
      operation,
    );
  }

  try {
    return (await response.json()) as T;
  } catch (error) {
    const message =
      operation === "fetch"
        ? "网页抓取接口返回了无效 JSON。"
        : "搜索接口返回了无效 JSON。";
    const errorOptions = { status: response.status, cause: error };
    throw operation === "fetch"
      ? new WebFetchProviderError(options.providerId, message, errorOptions)
      : new WebSearchProviderError(options.providerId, message, errorOptions);
  }
}
