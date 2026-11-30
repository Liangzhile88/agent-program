import { LlmProviderError } from "./error.js";

export type AdapterFailureStage = "request" | "response" | "stream";

export interface AdapterFailureContext {
  readonly label: string;
  readonly stage: AdapterFailureStage;
}

export function isAbortFailure(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function isTimeoutFailure(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

export function toAdapterFailure(
  error: unknown,
  context: AdapterFailureContext,
): LlmProviderError {
  if (error instanceof LlmProviderError) {
    return error;
  }

  if (isTimeoutFailure(error)) {
    return new LlmProviderError(`${context.label} 请求超时。`, {
      retryable: true,
      cause: error,
    });
  }

  const action =
    context.stage === "stream"
      ? "流式响应读取失败"
      : context.stage === "response"
        ? "响应处理失败"
        : "请求失败";
  return new LlmProviderError(`${context.label} ${action}。`, {
    retryable: true,
    cause: error,
  });
}
