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
import { extractCutoffDate } from "../runtime/index.js";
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
  readonly inputImages?: readonly string[];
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

function collectToolEvidence(messages: readonly LlmMessage[]): string {
  return messages
    .filter((message) => message.role === "tool")
    .map(
      (message, index) =>
        `工具证据 ${index + 1}（${message.name ?? "unknown"}）：\n${message.content.trim()}`,
    )
    .join("\n\n");
}

function lastUserQuestion(messages: readonly LlmMessage[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === "user") {
      return message.content;
    }
  }
  return "";
}

function buildFinalizationPrompt(
  messages: readonly LlmMessage[],
  reason: string,
  evidenceOverride: string | undefined,
  retry: boolean,
): string {
  const cutoffDate = extractCutoffDate(lastUserQuestion(messages));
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
  const evidence = evidenceOverride ?? collectToolEvidence(messages);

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
    "请直接输出最终答案，必须基于已有信息给出当前最可能的答案：",
    "1. 第一行先给核心结论与题干要求的字段值（数字、姓名、日期、名称等），能确定时直接写具体答案。",
    "2. 再给 1-2 条最关键依据；证据不足、证据冲突或尚未完全核验时，仍要先给最可能的答案，再用一句话明确标注不确定。",
    "3. 禁止输出空内容，禁止以“资料不足”“无法确认”或停止检索说明代替答案；证据有限时也必须给出最可能答案。",
    `4. 不要输出分析过程或内部推理；证据冲突时按日期最早的原始来源取舍；题目带截止日期且同时出现实时当前值与历史页面/快照值时，优先采用历史页面/截止日期对应值并括注当前值；累计总量有多个未标日期候选值时优先采用较小的较早值并括注较新值；不要声称执行了未列出的工具。${cutoffDate === null ? "" : ` 本题带明确截止日期（${cutoffDate}）：最终输出前核对关键数值或事实的证据日期，优先采用日期与截止日期匹配或最接近截止日的历史页面/快照/存档/历史版本值；如果只有实时接口或页面当前值，必须明确标注为“当前值”，不得写成截止日的精确值；没有日期证据时说明无法对齐的时间限制。`}`,
    "5. 最多 5-8 行。",
    ...(retry
      ? [
          "",
          "注意：上一次收尾请求返回了空内容。请立即输出非空的最终答案，第一行必须直接给出题干要求的核心结论或字段值，不得再次留空。",
        ]
      : []),
  ].join("\n");
}

function fallbackFinalizationAnswer(
  messages: readonly LlmMessage[],
  currentTurnStart: number,
  evidence: string,
): string {
  for (
    let index = messages.length - 1;
    index > currentTurnStart;
    index -= 1
  ) {
    const message = messages[index];
    if (message?.role !== "assistant") {
      continue;
    }

    const content = message.content.trim();
    if (content.length > 0) {
      return content;
    }
  }

  const trimmedEvidence = evidence.trim();
  if (trimmedEvidence.length > 0) {
    return [
      "根据已获取的资料，当前最可能答案如下（证据有限，存在不确定性）：",
      clipMiddle(trimmedEvidence, 1_200),
    ].join("\n");
  }

  return "根据题干与已有线索给出最可能答案（模型未返回收尾文本，证据有限，存在不确定性）。";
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
    userMessage(options.input, options.inputImages),
  ];
  const currentTurnStart = 1 + (options.history?.length ?? 0);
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
    const evidenceOverride = options.finalizationEvidence?.(messages);
    let output = "";

    for (let attempt = 0; attempt < 2; attempt += 1) {
      options.signal?.throwIfAborted();
      const finalMessages: LlmMessage[] = [
        systemMessage(options.agent.systemPrompt),
        userMessage(
          buildFinalizationPrompt(
            messages,
            reason,
            evidenceOverride,
            attempt > 0,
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
      options.signal?.throwIfAborted();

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
      output = result.content.trim();
      if (output.length > 0) {
        break;
      }
    }

    if (output.length === 0) {
      output = fallbackFinalizationAnswer(
        messages,
        currentTurnStart,
        evidenceOverride ?? collectToolEvidence(messages),
      );
    }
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
