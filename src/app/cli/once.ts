import { appendFileSync } from "node:fs";

import { AgentChatSession } from "../chat/index.js";
import { ChatSession } from "../chat/index.js";
import type { AppConfig } from "../config.js";
import type { AgentLoopEvent } from "../../core/agent-loop/index.js";
import { loadAttachmentImages } from "../attachment-images.js";
import { buildAppSystemPrompt } from "../prompt.js";
import { createActiveProvider } from "../providers.js";
import { createTheme } from "../tui/theme.js";
import { createConfiguredTools } from "../tools.js";
import { formatAgentToolEvent } from "../tool-events.js";
import { hasAttachments } from "../../core/runtime/index.js";
import {
  sanitizeDiagnosticText,
  type WebDiagnosticEvent,
} from "../../plugins/web/index.js";

function summarizeToolOutput(
  output: unknown,
): Record<string, unknown> | undefined {
  if (output === null || typeof output !== "object") {
    return undefined;
  }

  const value = output as Record<string, unknown>;
  const summary: Record<string, unknown> = {};

  if (typeof value.ok === "boolean") {
    summary.ok = value.ok;
  }
  if (typeof value.providerId === "string") {
    summary.providerId = value.providerId;
  }
  if (typeof value.cached === "boolean") {
    summary.cached = value.cached;
  }
  if (typeof value.truncated === "boolean") {
    summary.truncated = value.truncated;
  }
  if (typeof value.totalCharacters === "number") {
    summary.totalCharacters = value.totalCharacters;
  }
  if (Array.isArray(value.results)) {
    summary.resultCount = value.results.length;
  }
  if (typeof value.filteredCount === "number") {
    summary.filteredCount = value.filteredCount;
  }
  if (Array.isArray(value.attempts)) {
    summary.attemptCount = value.attempts.length;
    summary.attemptProviders = value.attempts.flatMap((attempt) => {
      if (attempt === null || typeof attempt !== "object") {
        return [];
      }
      const providerId = (attempt as Record<string, unknown>).providerId;
      return typeof providerId === "string" ? [providerId] : [];
    });
  }

  return Object.keys(summary).length > 0 ? summary : undefined;
}

// Control-flow metadata only: tool payloads and content may contain user data.
function eventLogRecord(event: AgentLoopEvent): Record<string, unknown> {
  const step = "step" in event ? { step: event.step } : {};
  const base = { time: Date.now(), type: event.type, ...step };

  switch (event.type) {
    case "model-start":
      return { ...base, estimatedInputTokens: event.estimatedInputTokens };
    case "model-end":
      return {
        ...base,
        durationMs: event.durationMs,
        toolCallCount: event.toolCallCount,
      };
    case "tool-start":
      return { ...base, tool: event.call.name, arguments: event.call.arguments };
    case "tool-end": {
      const summary = summarizeToolOutput(event.output);
      return {
        ...base,
        tool: event.call.name,
        durationMs: event.durationMs,
        ...(summary ?? {}),
      };
    }
    case "tool-error":
      return {
        ...base,
        tool: event.call.name,
        durationMs: event.durationMs,
        error: sanitizeDiagnosticText(event.error),
      };
    case "budget-exhausted":
      return { ...base, code: event.code, toolCalls: event.toolCalls };
    case "finalization-start":
      return { ...base, reason: event.reason, toolCalls: event.toolCalls };
    case "complete":
      return {
        ...base,
        steps: event.steps,
        toolCalls: event.toolCalls,
      };
    default:
      return base;
  }
}

function appendJsonLine(
  path: string,
  record: Record<string, unknown>,
): void {
  try {
    appendFileSync(path, `${JSON.stringify(record)}\n`, "utf8");
  } catch {
    // Event logging must never break the agent run.
  }
}

function appendEventLog(path: string, event: AgentLoopEvent): void {
  appendJsonLine(path, eventLogRecord(event));
}

export async function runOnce(config: AppConfig): Promise<void> {
  const prompt = config.prompt;

  if (prompt === undefined) {
    throw new Error("单次执行缺少问题文本。");
  }

  const rawEventLog = process.env.DSH_EVENT_LOG?.trim();
  const eventLog =
    rawEventLog !== undefined && rawEventLog.length > 0
      ? rawEventLog
      : undefined;
  const active = createActiveProvider(
    {
      provider: config.provider,
      ...(config.model === undefined ? {} : { model: config.model }),
    },
    eventLog === undefined
      ? undefined
      : (event) => {
          appendJsonLine(eventLog, {
            time: Date.now(),
            type: event.type,
            status: event.status,
            message: sanitizeDiagnosticText(event.message, 300),
          });
        },
  );
  const systemPrompt = buildAppSystemPrompt(
    config.systemPrompt,
    config.webSearch,
    config.webFetch,
    config.webSearch || config.webFetch,
  );
  const diagnosticLog =
    eventLog === undefined
      ? undefined
      : (event: WebDiagnosticEvent): void => {
          appendJsonLine(eventLog, { time: Date.now(), ...event });
        };
  const allTools = createConfiguredTools(
    config,
    diagnosticLog === undefined ? {} : { onDiagnostic: diagnosticLog },
  );
  const tools = hasAttachments(prompt)
    ? allTools.filter((tool) => tool.name !== "web-image-search")
    : allTools;
  const theme = createTheme(config.color);

  if (config.webSearch || config.webFetch) {
    const session = new AgentChatSession({
      provider: active.provider,
      providerLabel: active.label,
      model: active.model,
      systemPrompt,
      tools,
      maxSteps: config.maxSteps,
      maxToolCalls: config.maxToolCalls,
      maxTokens: config.maxTokens,
      finalizationReserveTokens: config.finalizationReserveTokens,
      maxSources: config.maxSources,
      maxCandidateUrls: config.maxCandidateUrls,
      temperature: config.temperature,
      ...(config.maxOutputTokens === undefined
        ? {}
        : { maxOutputTokens: config.maxOutputTokens }),
    });
    const attachmentImages = await loadAttachmentImages(prompt);
    const { images } = attachmentImages;

    if (eventLog !== undefined && attachmentImages.attempted > 0) {
      appendJsonLine(eventLog, {
        time: Date.now(),
        type: "input-images",
        attempted: attachmentImages.attempted,
        loaded: images.length,
      });
    }

    const output = await session.send(prompt, {
      ...(images.length === 0 ? {} : { images }),
      onEvent: (event) => {
        if (eventLog !== undefined) {
          appendEventLog(eventLog, event);
        }

        const line = formatAgentToolEvent(event, theme);

        if (line !== null) {
          process.stderr.write(line);
        }
      },
    });
    process.stdout.write(output.endsWith("\n") ? output : `${output}\n`);
    return;
  }

  const session = new ChatSession({
    provider: active.provider,
    providerLabel: active.label,
    model: active.model,
    systemPrompt,
    temperature: config.temperature,
    ...(config.maxOutputTokens === undefined
      ? {}
      : { maxOutputTokens: config.maxOutputTokens }),
  });
  let answer = "";

  for await (const event of session.send(prompt)) {
    if (event.type === "text-delta") {
      answer += event.delta;
    }
  }

  process.stdout.write(answer.endsWith("\n") ? answer : `${answer}\n`);
}
