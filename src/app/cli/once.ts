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
    case "tool-end":
      return {
        ...base,
        tool: event.call.name,
        durationMs: event.durationMs,
      };
    case "tool-error":
      return {
        ...base,
        tool: event.call.name,
        durationMs: event.durationMs,
        error: event.error,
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

function appendEventLog(path: string, event: AgentLoopEvent): void {
  try {
    appendFileSync(path, `${JSON.stringify(eventLogRecord(event))}\n`, "utf8");
  } catch {
    // Event logging must never break the agent run.
  }
}

export async function runOnce(config: AppConfig): Promise<void> {
  const prompt = config.prompt;

  if (prompt === undefined) {
    throw new Error("单次执行缺少问题文本。");
  }

  const eventLog = process.env.DSH_EVENT_LOG?.trim();
  const active = createActiveProvider(
    {
      provider: config.provider,
      ...(config.model === undefined ? {} : { model: config.model }),
    },
    eventLog === undefined || eventLog.length === 0
      ? undefined
      : (event) => {
          try {
            appendFileSync(
              eventLog,
              `${JSON.stringify({
                time: Date.now(),
                type: event.type,
                status: event.status,
                message: event.message.slice(0, 300),
              })}\n`,
              "utf8",
            );
          } catch {
            // Diagnostics must never break the agent run.
          }
        },
  );
  const systemPrompt = buildAppSystemPrompt(
    config.systemPrompt,
    config.webSearch,
    config.webFetch,
    config.webSearch || config.webFetch,
  );
  const allTools = createConfiguredTools(config);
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

    if (
      eventLog !== undefined &&
      eventLog.length > 0 &&
      attachmentImages.attempted > 0
    ) {
      try {
        appendFileSync(
          eventLog,
          `${JSON.stringify({
            time: Date.now(),
            type: "input-images",
            attempted: attachmentImages.attempted,
            loaded: images.length,
          })}\n`,
          "utf8",
        );
      } catch {
        // Diagnostics must never break the agent run.
      }
    }

    const output = await session.send(prompt, {
      ...(images.length === 0 ? {} : { images }),
      onEvent: (event) => {
        if (eventLog !== undefined && eventLog.length > 0) {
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
