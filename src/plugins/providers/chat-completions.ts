import {
  LlmConfigurationError,
  LlmProviderError,
} from "../../core/llm/error.js";
import { toAdapterFailure } from "../../core/llm/adapter-failure.js";
import { isRetryableStatus } from "../../core/llm/retry-policy.js";
import type {
  LlmMessage,
  LlmProvider,
  LlmRequest,
  LlmResult,
  LlmStreamEvent,
  LlmToolCall,
} from "../../core/llm/types.js";

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface ChatCompletionsProviderConfig<Id extends string> {
  readonly id: Id;
  readonly label: string;
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly model?: string;
  readonly timeoutMs: number;
  readonly fetchImpl?: FetchLike;
  readonly onImageFallback?: (status: number, message: string) => void;
}

type ChatContentPart =
  | {
      readonly type: "text";
      readonly text: string;
    }
  | {
      readonly type: "image_url";
      readonly image_url: {
        readonly url: string;
      };
    };

interface ChatRequestMessage {
  readonly role: LlmMessage["role"];
  readonly content: string | readonly ChatContentPart[];
  readonly name?: string;
  readonly tool_call_id?: string;
  readonly tool_calls?: readonly {
    readonly id: string;
    readonly type: "function";
    readonly function: {
      readonly name: string;
      readonly arguments: string;
    };
  }[];
}

interface ChatResponseMessage {
  readonly content?: string | null;
  readonly tool_calls?: readonly {
    readonly id?: string;
    readonly type?: string;
    readonly function?: {
      readonly name?: string;
      readonly arguments?: string;
    };
  }[];
}

interface ChatResponse {
  readonly model?: string;
  readonly usage?: {
    readonly prompt_tokens?: number;
    readonly completion_tokens?: number;
    readonly total_tokens?: number;
  };
  readonly choices?: readonly {
    readonly message?: ChatResponseMessage;
    readonly finish_reason?: string | null;
  }[];
}

interface ChatStreamChunk {
  readonly error?: {
    readonly message?: string;
  };
  readonly choices?: readonly {
    readonly delta?: {
      readonly content?: string | null;
    };
    readonly finish_reason?: string | null;
  }[];
}

interface ParsedStreamLine {
  readonly done: boolean;
  readonly delta: string;
  readonly finishReason: string | null;
}

export function normalizeChatCompletionsBaseUrl(
  value: string,
  variableName: string,
): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch (error) {
    throw new LlmConfigurationError(`${variableName} 无效：${value}`, {
      cause: error,
    });
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new LlmConfigurationError(
      `${variableName} 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

function toChatMessage(message: LlmMessage): ChatRequestMessage {
  if (message.role === "tool" && message.toolCallId === undefined) {
    throw new LlmConfigurationError("tool 消息缺少 toolCallId。");
  }

  const toolCalls = message.toolCalls?.map((call) => ({
    id: call.id,
    type: "function" as const,
    function: {
      name: call.name,
      arguments: JSON.stringify(call.arguments),
    },
  }));
  const images = message.images ?? [];
  const content: string | readonly ChatContentPart[] =
    images.length === 0
      ? message.content
      : [
          ...(message.content.length === 0
            ? []
            : [{ type: "text" as const, text: message.content }]),
          ...images.map((url) => ({
            type: "image_url" as const,
            image_url: { url },
          })),
        ];

  return {
    role: message.role,
    content,
    ...(message.name === undefined ? {} : { name: message.name }),
    ...(message.toolCallId === undefined
      ? {}
      : { tool_call_id: message.toolCallId }),
    ...(toolCalls === undefined ? {} : { tool_calls: toolCalls }),
  };
}

function resolveModel(
  request: LlmRequest,
  defaultModel: string | undefined,
  label: string,
): string {
  const model = request.model?.trim() || defaultModel?.trim();

  if (model === undefined || model.length === 0) {
    throw new LlmConfigurationError(`缺少 ${label} 模型名称。`);
  }

  return model;
}

function parseToolArguments(
  callId: string,
  args: string | undefined,
): Readonly<Record<string, unknown>> {
  if (args === undefined || args.trim().length === 0) {
    return {};
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(args);
  } catch (error) {
    throw new LlmProviderError(`工具 ${callId} 的参数不是有效 JSON。`, {
      cause: error,
    });
  }

  if (
    parsed === null ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new LlmProviderError(`工具 ${callId} 的参数必须是 JSON 对象。`);
  }

  return parsed as Readonly<Record<string, unknown>>;
}

function parseToolCalls(message: ChatResponseMessage): LlmToolCall[] {
  return (message.tool_calls ?? []).flatMap((call, index) => {
    const name = call.function?.name?.trim();

    if (name === undefined || name.length === 0) {
      throw new LlmProviderError(`返回的第 ${index + 1} 个工具调用缺少名称。`);
    }

    const id = call.id?.trim() || `tool-call-${index + 1}`;
    return [
      {
        id,
        name,
        arguments: parseToolArguments(id, call.function?.arguments),
      },
    ];
  });
}

async function readErrorMessage(response: Response): Promise<string> {
  const text = await response.text();

  if (text.length === 0) {
    return `HTTP ${response.status}`;
  }

  try {
    const parsed = JSON.parse(text) as {
      readonly error?: { readonly message?: string };
      readonly message?: string;
    };
    return (
      parsed.error?.message ??
      parsed.message ??
      `HTTP ${response.status}`
    );
  } catch {
    return `HTTP ${response.status}: ${text.slice(0, 500)}`;
  }
}

function stripImages(request: LlmRequest): LlmRequest | null {
  let changed = false;
  const messages = request.messages.map((message) => {
    if (message.images === undefined || message.images.length === 0) {
      return message;
    }
    changed = true;
    return {
      role: message.role,
      content: message.content,
      ...(message.name === undefined ? {} : { name: message.name }),
      ...(message.toolCallId === undefined
        ? {}
        : { toolCallId: message.toolCallId }),
      ...(message.toolCalls === undefined
        ? {}
        : { toolCalls: message.toolCalls }),
    };
  });

  return changed ? { ...request, messages } : null;
}

function rejectsImages(status: number, message: string): boolean {
  return (
    (status === 400 || status === 415 || status === 422) &&
    /image|vision|multimodal|unsupported|content.?type/iu.test(message)
  );
}

function buildBody(
  request: LlmRequest,
  model: string,
  stream: boolean,
): Record<string, unknown> {
  return {
    model,
    messages: request.messages.map(toChatMessage),
    stream,
    ...(request.temperature === undefined
      ? {}
      : { temperature: request.temperature }),
    ...(request.maxOutputTokens === undefined
      ? {}
      : { max_tokens: request.maxOutputTokens }),
    ...(request.tools === undefined || request.tools.length === 0
      ? {}
      : {
          tools: request.tools.map((tool) => ({
            type: "function" as const,
            function: {
              name: tool.name,
              description: tool.description,
              parameters: tool.inputSchema,
            },
          })),
        }),
  };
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

function parseStreamLine(
  line: string,
  label: string,
): ParsedStreamLine | null {
  const normalized = line.trim();

  if (!normalized.startsWith("data:")) {
    return null;
  }

  const payload = normalized.slice(5).trim();

  if (payload === "[DONE]") {
    return { done: true, delta: "", finishReason: null };
  }

  if (payload.length === 0) {
    return null;
  }

  let chunk: ChatStreamChunk;

  try {
    chunk = JSON.parse(payload) as ChatStreamChunk;
  } catch (error) {
    throw new LlmProviderError(`${label} 流式响应包含无效 JSON。`, {
      cause: error,
    });
  }

  if (chunk.error?.message !== undefined) {
    throw new LlmProviderError(`${label} 流式调用失败：${chunk.error.message}`);
  }

  const choice = chunk.choices?.[0];
  return {
    done: false,
    delta: choice?.delta?.content ?? "",
    finishReason: choice?.finish_reason ?? null,
  };
}

export function createChatCompletionsProvider<const Id extends string>(
  config: ChatCompletionsProviderConfig<Id>,
): LlmProvider & { readonly id: Id } {
  const fetchImpl = config.fetchImpl ?? fetch;
  const endpoint = config.baseUrl.endsWith("/chat/completions")
    ? config.baseUrl
    : `${config.baseUrl}/chat/completions`;

  const post = async (
    request: LlmRequest,
    model: string,
    stream: boolean,
    signal?: AbortSignal,
  ): Promise<Response> => {
    try {
      return await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Accept: stream ? "text/event-stream" : "application/json",
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildBody(request, model, stream)),
        signal: combineSignals(signal, config.timeoutMs),
      });
    } catch (error) {
      if (signal?.aborted === true) {
        throw error;
      }

      throw toAdapterFailure(error, {
        label: config.label,
        stage: "request",
      });
    }
  };

  const send = async (
    request: LlmRequest,
    model: string,
    stream: boolean,
    signal?: AbortSignal,
  ): Promise<Response> => {
    let response = await post(request, model, stream, signal);
    if (response.ok) return response;

    const message = await readErrorMessage(response);
    const fallback = stripImages(request);

    if (fallback !== null && rejectsImages(response.status, message)) {
      config.onImageFallback?.(response.status, message);
      response = await post(fallback, model, stream, signal);
      if (response.ok) return response;
      throw new LlmProviderError(
        `${config.label} 接口返回错误：${await readErrorMessage(response)}`,
        {
          status: response.status,
          retryable: isRetryableStatus(response.status),
        },
      );
    }

    throw new LlmProviderError(
      `${config.label} 接口返回错误：${message}`,
      {
        status: response.status,
        retryable: isRetryableStatus(response.status),
      },
    );
  };

  return {
    id: config.id,
    complete: async (
      request: LlmRequest,
      signal?: AbortSignal,
    ): Promise<LlmResult> => {
      const model = resolveModel(request, config.model, config.label);
      const response = await send(request, model, false, signal);
      let data: ChatResponse;

      try {
        data = (await response.json()) as ChatResponse;
      } catch (error) {
        throw new LlmProviderError(`${config.label} 返回了无效 JSON。`, {
          status: response.status,
          cause: error,
        });
      }

      const choice = data.choices?.[0];
      const message = choice?.message;

      if (choice === undefined || message === undefined) {
        throw new LlmProviderError(
          `${config.label} 响应中缺少 choices[0].message。`,
          { status: response.status },
        );
      }

      const toolCalls = parseToolCalls(message);
      const inputTokens = data.usage?.prompt_tokens;
      const outputTokens = data.usage?.completion_tokens;
      const totalTokens = data.usage?.total_tokens;
      return {
        model: data.model ?? model,
        content: message.content ?? "",
        finishReason: choice.finish_reason ?? null,
        ...(toolCalls.length === 0 ? {} : { toolCalls }),
        ...(inputTokens === undefined ||
        outputTokens === undefined ||
        totalTokens === undefined
          ? {}
          : {
              usage: {
                inputTokens,
                outputTokens,
                totalTokens,
              },
            }),
      };
    },
    stream: async function* (
      request: LlmRequest,
      signal?: AbortSignal,
    ): AsyncIterable<LlmStreamEvent> {
      const model = resolveModel(request, config.model, config.label);
      const response = await send(request, model, true, signal);

      if (response.body === null) {
        throw new LlmProviderError(`${config.label} 流式响应没有 body。`, {
          status: response.status,
        });
      }

      yield { type: "start", model };

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finishReason: string | null = null;
      let ended = false;
      let completed = false;

      try {
        while (!ended) {
          const result = await reader.read();

          if (result.done) {
            buffer += decoder.decode();
            completed = true;
          } else {
            buffer += decoder.decode(result.value, { stream: true });
          }

          let newlineIndex = buffer.indexOf("\n");

          while (newlineIndex >= 0) {
            const line = buffer.slice(0, newlineIndex).replace(/\r$/u, "");
            buffer = buffer.slice(newlineIndex + 1);
            const parsed = parseStreamLine(line, config.label);

            if (parsed?.done === true) {
              ended = true;
              break;
            }

            if (parsed !== null) {
              if (parsed.finishReason !== null) {
                finishReason = parsed.finishReason;
              }

              if (parsed.delta.length > 0) {
                yield { type: "text-delta", delta: parsed.delta };
              }
            }

            newlineIndex = buffer.indexOf("\n");
          }

          if (result.done) {
            const parsed = parseStreamLine(buffer, config.label);

            if (parsed?.done !== true && parsed !== null) {
              if (parsed.finishReason !== null) {
                finishReason = parsed.finishReason;
              }

              if (parsed.delta.length > 0) {
                yield { type: "text-delta", delta: parsed.delta };
              }
            }

            ended = true;
          }
        }
      } catch (error) {
        if (signal?.aborted === true) {
          throw error;
        }

        throw toAdapterFailure(error, {
          label: config.label,
          stage: "stream",
        });
      } finally {
        if (!completed) {
          try {
            await reader.cancel();
          } catch {
            // The request may already have been aborted.
          }
        }

        reader.releaseLock();
      }

      yield { type: "done", finishReason };
    },
  };
}
