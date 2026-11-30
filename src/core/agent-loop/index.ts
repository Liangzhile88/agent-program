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
} from "../llm/types.js";

const DEFAULT_MAX_STEPS = 8;

export interface RunAgentLoopOptions {
  readonly agent: AgentDefinition;
  readonly provider: LlmProvider;
  readonly input: string;
  readonly history?: readonly LlmMessage[];
  readonly maxSteps?: number;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly signal?: AbortSignal;
  readonly onEvent?: (event: AgentLoopEvent) => void;
}

export type AgentLoopEvent =
  | {
      readonly type: "step-start";
      readonly step: number;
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
      readonly type: "complete";
      readonly output: string;
      readonly steps: number;
    };

export interface AgentLoopResult {
  readonly output: string;
  readonly messages: readonly LlmMessage[];
  readonly steps: number;
}

function serializeToolOutput(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value) ?? String(value);
}

function findTool(agent: AgentDefinition, name: string) {
  const tool = agent.tools.find((candidate) => candidate.name === name);

  if (tool === undefined) {
    throw new Error(`Agent ${agent.id} 没有注册工具：${name}`);
  }

  return tool;
}

export async function runAgentLoop(
  options: RunAgentLoopOptions,
): Promise<AgentLoopResult> {
  const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;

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

  for (let step = 1; step <= maxSteps; step += 1) {
    options.onEvent?.({ type: "step-start", step });
    const result: LlmResult = await options.provider.complete(request);
    const toolCalls = result.toolCalls ?? [];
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
      });
      return { output: result.content, messages, steps: step };
    }

    messages.push({
      role: "assistant",
      content: result.content,
      toolCalls,
    });

    for (const call of toolCalls) {
      const tool = findTool(options.agent, call.name);
      const startedAt = performance.now();
      options.onEvent?.({ type: "tool-start", step, call });
      let output: unknown;

      try {
        output = await tool.execute(
          call.arguments,
          options.signal === undefined ? {} : { signal: options.signal },
        );
      } catch (error) {
        options.onEvent?.({
          type: "tool-error",
          step,
          call,
          durationMs: Math.round(performance.now() - startedAt),
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }

      options.onEvent?.({
        type: "tool-end",
        step,
        call,
        durationMs: Math.round(performance.now() - startedAt),
        output,
      });
      messages.push(
        toolMessage(serializeToolOutput(output), {
          name: call.name,
          toolCallId: call.id,
        }),
      );
    }
  }

  throw new Error(`Agent ${options.agent.id} 超过最大执行步数：${maxSteps}`);
}
