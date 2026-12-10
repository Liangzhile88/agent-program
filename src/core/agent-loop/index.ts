import type { AgentDefinition } from "../agent/types.js";
import {
  systemMessage,
  toolMessage,
  userMessage,
} from "../llm/message.js";
import type {
  LlmMessage,
  LlmProvider,
  LlmRequest,
  LlmResult,
  LlmToolCall,
  LlmUsage,
} from "../llm/types.js";
import type { AgentToolGuard } from "../tools/types.js";
import {
  ToolInputValidationError,
  validateToolArguments,
} from "../tools/validate.js";

const DEFAULT_MAX_STEPS = 8;

export type AgentLoopStopCode =
  | "max_steps"
  | "max_tool_calls"
  | "max_tokens";

export class AgentLoopBudgetError extends Error {
  readonly code: AgentLoopStopCode;
  readonly messages: readonly LlmMessage[];

  constructor(
    code: AgentLoopStopCode,
    message: string,
    messages: readonly LlmMessage[] = [],
  ) {
    super(message);
    this.name = "AgentLoopBudgetError";
    this.code = code;
    this.messages = [...messages];
  }
}

export interface RunAgentLoopOptions {
  readonly agent: AgentDefinition;
  readonly provider: LlmProvider;
  readonly input: string;
  readonly history?: readonly LlmMessage[];
  readonly maxSteps?: number;
  readonly maxToolCalls?: number;
  readonly maxTokens?: number;
  readonly finalizationReserveTokens?: number;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly signal?: AbortSignal;
  readonly toolGuard?: AgentToolGuard;
  readonly serializeToolOutput?: (
    call: LlmToolCall,
    output: unknown,
  ) => string;
  readonly finalizationEvidence?: (
    messages: readonly LlmMessage[],
  ) => string | undefined;
  readonly onEvent?: (event: AgentLoopEvent) => void;
}

export type AgentLoopEvent =
  | {
      readonly type: "step-start";
      readonly step: number;
    }
  | {
      readonly type: "model-start";
      readonly step: number;
      readonly model: string;
      readonly estimatedInputTokens: number;
    }
  | {
      readonly type: "model-end";
      readonly step: number;
      readonly model: string;
      readonly durationMs: number;
      readonly toolCallCount: number;
      readonly usage?: LlmUsage;
    }
  | {
      readonly type: "assistant";
      readonly step: number;
      readonly content: string;
      readonly toolCalls: readonly LlmToolCall[];
    }
  | {
      readonly type: "tool-start";
      readonly step: number;
      readonly call: LlmToolCall;
    }
  | {
      readonly type: "tool-end";
      readonly step: number;
      readonly call: LlmToolCall;
      readonly durationMs: number;
      readonly output: unknown;
    }
  | {
      readonly type: "tool-error";
      readonly step: number;
      readonly call: LlmToolCall;
      readonly durationMs: number;
      readonly error: string;
    }
  | {
      readonly type: "budget-exhausted";
      readonly code: AgentLoopStopCode;
      readonly message: string;
      readonly step: number;
      readonly toolCalls: number;
      readonly usage: LlmUsage | null;
    }
  | {
      readonly type: "finalization-start";
      readonly reason: string;
      readonly step: number;
      readonly toolCalls: number;
    }
  | {
      readonly type: "complete";
      readonly output: string;
      readonly steps: number;
      readonly toolCalls: number;
      readonly usage: LlmUsage | null;
    };

export interface AgentLoopResult {
  readonly output: string;
  readonly messages: readonly LlmMessage[];
  readonly steps: number;
  readonly toolCalls: number;
  readonly usage: LlmUsage | null;
}

function serializeToolOutput(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function estimateTokens(value: unknown): number {
  const serialized =
    typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  return Math.max(1, Math.ceil(serialized.length / 3));
}

function positiveIntegerOrUndefined(
  value: number | undefined,
  name: string,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} 必须是正整数。`);
  }

  return value;
}

function addUsage(current: LlmUsage, next: LlmUsage): LlmUsage {
  return {
    inputTokens: current.inputTokens + next.inputTokens,
    outputTokens: current.outputTokens + next.outputTokens,
    totalTokens: current.totalTokens + next.totalTokens,
  };
}

function toolFailureMessage(
  errorType: string,
  message: string,
  details: Readonly<Record<string, unknown>> = {},
): string {
  return JSON.stringify({
    ok: false,
    errorType,
    message,
    ...details,
  });
}

function appendToolBudgetFailures(
  messages: LlmMessage[],
  toolCalls: readonly LlmToolCall[],
  message: string,
): void {
  for (const call of toolCalls) {
    messages.push(
      toolMessage(
        toolFailureMessage("budget_exhausted", message, {
          tool: call.name,
        }),
        {
          name: call.name,
          toolCallId: call.id,
        },
      ),
    );
  }
}

function clipMiddle(value: string, maximum: number): string {
  const characters = [...value];
  if (characters.length <= maximum) {
    return value;
  }

  const half = Math.floor((maximum - 20) / 2);
  return [
    characters.slice(0, half).join(""),
    "\n...[中间内容已压缩]...\n",
    characters.slice(-half).join(""),
  ].join("");
}

function buildFinalizationPrompt(
  messages: readonly LlmMessage[],
  reason: string,
  evidenceOverride?: string,
): string {
  const conversation = messages
    .filter(
      (message) =>
        message.role === "user" ||
        (message.role === "assistant" && message.content.trim().length > 0),
    )
    .map(
      (message) =>
        `${message.role === "user" ? "用户" : "助手"}：${message.content.trim()}`,
    )
    .join("\n\n");
  const evidence =
    evidenceOverride ??
    messages
      .filter((message) => message.role === "tool")
      .map(
        (message, index) =>
          `工具证据 ${index + 1}（${message.name ?? "unknown"}）：\n${message.content.trim()}`,
      )
      .join("\n\n");

  return [
    "运行控制已停止继续调用工具。",
    `停止原因：${reason}`,
    "",
    "已有对话：",
    clipMiddle(conversation, 12_000) || "无",
    "",
    "已有工具证据：",
    clipMiddle(evidence, 30_000) || "无",
    "",
    "请只根据上述对话和证据一次完成回答。",
    "明确区分已确认事实、合理推断和无法核验的信息；不要声称执行了未列出的工具。",
  ].join("\n");
}

export async function runAgentLoop(
  options: RunAgentLoopOptions,
): Promise<AgentLoopResult> {
  const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
  const maxToolCalls = positiveIntegerOrUndefined(
    options.maxToolCalls,
    "maxToolCalls",
  );
  const maxTokens = positiveIntegerOrUndefined(
    options.maxTokens,
    "maxTokens",
  );
  const finalizationReserveTokens =
    positiveIntegerOrUndefined(
      options.finalizationReserveTokens,
      "finalizationReserveTokens",
    ) ?? 0;

  if (
    maxTokens !== undefined &&
    finalizationReserveTokens >= maxTokens
  ) {
    throw new Error("finalizationReserveTokens 必须小于 maxTokens。");
  }

  const softTokenLimit =
    maxTokens === undefined
      ? undefined
      : finalizationReserveTokens > 0 &&
          finalizationReserveTokens < maxTokens
        ? maxTokens - finalizationReserveTokens
        : maxTokens;
  let executedToolCalls = 0;
  let usage: LlmUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };
  let hasUsage = false;
  let estimatedTokenUsage = 0;
  const serializeOutput =
    options.serializeToolOutput ??
    ((_call: LlmToolCall, output: unknown) =>
      serializeToolOutput(output));

  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    throw new Error("maxSteps 必须是正整数。");
  }

  const messages: LlmMessage[] = [
    systemMessage(options.agent.systemPrompt),
    ...(options.history ?? []),
    userMessage(options.input),
  ];
  const request: LlmRequest = {
    model: options.agent.model,
    messages,
    tools: options.agent.tools,
    ...(options.temperature === undefined
      ? {}
      : { temperature: options.temperature }),
    ...(options.maxOutputTokens === undefined
      ? {}
      : { maxOutputTokens: options.maxOutputTokens }),
  };

  const stopForBudget = (
    code: AgentLoopStopCode,
    message: string,
    step: number,
  ): never => {
    options.onEvent?.({
      type: "budget-exhausted",
      code,
      message,
      step,
      toolCalls: executedToolCalls,
      usage: hasUsage ? usage : null,
    });
    throw new AgentLoopBudgetError(code, message, messages);
  };

  const finalize = async (
    reason: string,
    step: number,
  ): Promise<AgentLoopResult> => {
    options.signal?.throwIfAborted();
    options.onEvent?.({
      type: "finalization-start",
      reason,
      step,
      toolCalls: executedToolCalls,
    });
    const finalMessages: LlmMessage[] = [
      systemMessage(options.agent.systemPrompt),
      userMessage(
        buildFinalizationPrompt(
          messages,
          reason,
          options.finalizationEvidence?.(messages),
        ),
      ),
    ];
    const finalRequest: LlmRequest = {
      model: options.agent.model,
      messages: finalMessages,
      ...(options.temperature === undefined
        ? {}
        : { temperature: options.temperature }),
      ...(options.maxOutputTokens === undefined
        ? {}
        : { maxOutputTokens: options.maxOutputTokens }),
    };
    options.onEvent?.({
      type: "model-start",
      step,
      model: options.agent.model,
      estimatedInputTokens: estimateTokens(finalMessages),
    });
    const startedAt = performance.now();
    const result = await options.provider.complete(
      finalRequest,
      options.signal,
    );
    const durationMs = Math.round(performance.now() - startedAt);

    if (result.usage !== undefined) {
      usage = addUsage(usage, result.usage);
      hasUsage = true;
      estimatedTokenUsage += result.usage.totalTokens;
    } else {
      estimatedTokenUsage +=
        estimateTokens(finalMessages) +
        estimateTokens(result.content);
    }

    options.onEvent?.({
      type: "model-end",
      step,
      model: result.model,
      durationMs,
      toolCallCount: 0,
      ...(result.usage === undefined ? {} : { usage: result.usage }),
    });
    const output =
      result.content.trim() ||
      "已停止继续检索，但当前资料不足以生成可靠回答。建议缩小问题范围后重试。";
    const completedMessages: LlmMessage[] = [
      ...messages,
      { role: "assistant", content: output },
    ];
    options.onEvent?.({
      type: "complete",
      output,
      steps: step,
      toolCalls: executedToolCalls,
      usage: hasUsage ? usage : null,
    });
    return {
      output,
      messages: completedMessages,
      steps: step,
      toolCalls: executedToolCalls,
      usage: hasUsage ? usage : null,
    };
  };

  for (let step = 1; step <= maxSteps; step += 1) {
    options.signal?.throwIfAborted();
    const estimatedInputTokens = estimateTokens(messages);

    if (
      softTokenLimit !== undefined &&
      estimatedTokenUsage + estimatedInputTokens > softTokenLimit
    ) {
      if (finalizationReserveTokens > 0) {
        return finalize(
          `已达到 Token 软预算 ${softTokenLimit}，停止继续检索。`,
          step,
        );
      }
      stopForBudget(
        "max_tokens",
        `Agent ${options.agent.id} 超过 Token 预算：${maxTokens}`,
        step,
      );
    }

    options.onEvent?.({ type: "step-start", step });
    options.onEvent?.({
      type: "model-start",
      step,
      model: options.agent.model,
      estimatedInputTokens,
    });
    const startedAt = performance.now();
    const result: LlmResult = await options.provider.complete(
      request,
      options.signal,
    );
    const durationMs = Math.round(performance.now() - startedAt);
    options.signal?.throwIfAborted();

    const toolCalls = result.toolCalls ?? [];
    if (result.usage === undefined) {
      estimatedTokenUsage +=
        estimatedInputTokens +
        estimateTokens({
          content: result.content,
          toolCalls,
        });
    } else {
      usage = addUsage(usage, result.usage);
      hasUsage = true;
      estimatedTokenUsage += result.usage.totalTokens;
    }

    options.onEvent?.({
      type: "model-end",
      step,
      model: result.model,
      durationMs,
      toolCallCount: toolCalls.length,
      ...(result.usage === undefined ? {} : { usage: result.usage }),
    });
    options.onEvent?.({
      type: "assistant",
      step,
      content: result.content,
      toolCalls,
    });

    if (toolCalls.length === 0) {
      messages.push({ role: "assistant", content: result.content });
      options.onEvent?.({
        type: "complete",
        output: result.content,
        steps: step,
        toolCalls: executedToolCalls,
        usage: hasUsage ? usage : null,
      });
      return {
        output: result.content,
        messages,
        steps: step,
        toolCalls: executedToolCalls,
        usage: hasUsage ? usage : null,
      };
    }

    messages.push({
      role: "assistant",
      content: result.content,
      toolCalls,
    });

    if (
      softTokenLimit !== undefined &&
      estimatedTokenUsage > softTokenLimit
    ) {
      const message = `Agent ${options.agent.id} 超过 Token 预算：${maxTokens}`;
      appendToolBudgetFailures(messages, toolCalls, message);
      if (finalizationReserveTokens > 0) {
        return finalize(
          `已达到 Token 软预算 ${softTokenLimit}，停止继续检索。`,
          step,
        );
      }
      stopForBudget("max_tokens", message, step);
    }

    for (let callIndex = 0; callIndex < toolCalls.length; callIndex += 1) {
      options.signal?.throwIfAborted();
      const call = toolCalls[callIndex];

      if (call === undefined) {
        continue;
      }

      if (
        maxToolCalls !== undefined &&
        executedToolCalls >= maxToolCalls
      ) {
        const message = `Agent ${options.agent.id} 超过工具调用预算：${maxToolCalls}`;
        appendToolBudgetFailures(
          messages,
          toolCalls.slice(callIndex),
          message,
        );
        if (finalizationReserveTokens > 0) {
          return finalize(
            `已达到工具调用预算 ${maxToolCalls}，停止继续检索。`,
            step,
          );
        }
        stopForBudget("max_tool_calls", message, step);
      }

      executedToolCalls += 1;
      const tool = options.agent.tools.find(
        (candidate) => candidate.name === call.name,
      );
      const startedAt = performance.now();
      options.onEvent?.({ type: "tool-start", step, call });

      const guardDecision = options.toolGuard?.beforeCall?.(call);
      if (guardDecision !== undefined && !guardDecision.allow) {
        const message =
          guardDecision.message ?? "工具调用被运行策略拒绝。";
        options.onEvent?.({
          type: "tool-error",
          step,
          call,
          durationMs: 0,
          error: message,
        });
        messages.push(
          toolMessage(
            toolFailureMessage(
              guardDecision.errorType ?? "tool_blocked",
              message,
              { tool: call.name, arguments: call.arguments },
            ),
            {
              name: call.name,
              toolCallId: call.id,
            },
          ),
        );
        if (guardDecision.stop === true) {
          appendToolBudgetFailures(
            messages,
            toolCalls.slice(callIndex + 1),
            message,
          );
          return finalize(message, step);
        }
        continue;
      }

      if (tool === undefined) {
        const message = `Agent ${options.agent.id} 没有注册工具：${call.name}`;
        options.onEvent?.({
          type: "tool-error",
          step,
          call,
          durationMs: 0,
          error: message,
        });
        messages.push(
          toolMessage(
            toolFailureMessage("unknown_tool", message, {
              availableTools: options.agent.tools.map(
                (candidate) => candidate.name,
              ),
            }),
            {
              name: call.name,
              toolCallId: call.id,
            },
          ),
        );
        continue;
      }

      let output: unknown;

      try {
        validateToolArguments(tool.inputSchema, call.arguments);
        output = await tool.execute(
          call.arguments,
          options.signal === undefined ? {} : { signal: options.signal },
        );
      } catch (error) {
        if (options.signal?.aborted === true) {
          throw error;
        }

        const message = error instanceof Error ? error.message : String(error);
        const errorType =
          error instanceof ToolInputValidationError
            ? "invalid_arguments"
            : "tool_execution_failed";
        options.onEvent?.({
          type: "tool-error",
          step,
          call,
          durationMs: Math.round(performance.now() - startedAt),
          error: message,
        });
        messages.push(
          toolMessage(
            toolFailureMessage(errorType, message, {
              tool: call.name,
              arguments: call.arguments,
            }),
            {
              name: call.name,
              toolCallId: call.id,
            },
          ),
        );
        continue;
      }

      options.onEvent?.({
        type: "tool-end",
        step,
        call,
        durationMs: Math.round(performance.now() - startedAt),
        output,
      });
      messages.push(
        toolMessage(serializeOutput(call, output), {
          name: call.name,
          toolCallId: call.id,
        }),
      );
      const progressDecision = options.toolGuard?.afterCall?.(
        call,
        output,
      );
      if (progressDecision?.stop === true) {
        const reason =
          progressDecision.reason ?? "检测到搜索没有新进展，停止继续检索。";
        appendToolBudgetFailures(
          messages,
          toolCalls.slice(callIndex + 1),
          reason,
        );
        return finalize(
          reason,
          step,
        );
      }
    }
  }

  if (finalizationReserveTokens > 0) {
    return finalize(
      `已达到最大执行步数 ${maxSteps}，停止继续检索。`,
      maxSteps,
    );
  }

  return stopForBudget(
    "max_steps",
    `Agent ${options.agent.id} 超过最大执行步数：${maxSteps}`,
    maxSteps,
  );
}
