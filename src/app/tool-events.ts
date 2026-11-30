import type { AgentLoopEvent } from "../core/agent-loop/index.js";
import type {
  WebFetchToolSuccess,
  WebFetchToolResult,
  WebSearchToolResult,
} from "../plugins/web/index.js";
import type { AppTheme } from "./tui/theme.js";

function isWebSearchResult(value: unknown): value is WebSearchToolResult {
  if (value === null || typeof value !== "object") {
    return false;
  }

  const result = value as Record<string, unknown>;
  return (
    typeof result.providerId === "string" &&
    typeof result.query === "string" &&
    Array.isArray(result.results)
  );
}

function isWebFetchResult(value: unknown): value is WebFetchToolSuccess {
  if (value === null || typeof value !== "object") {
    return false;
  }

  const result = value as Record<string, unknown>;
  return (
    result.ok === true &&
    typeof result.url === "string" &&
    typeof result.title === "string" &&
    typeof result.content === "string" &&
    typeof result.totalCharacters === "number"
  );
}

function isWebFetchFailure(
  value: unknown,
): value is Extract<WebFetchToolResult, { ok: false }> {
  if (value === null || typeof value !== "object") {
    return false;
  }

  const result = value as Record<string, unknown>;
  return result.ok === false && typeof result.error === "string";
}

function compactArguments(value: Readonly<Record<string, unknown>>): string {
  const serialized = JSON.stringify(value);
  return serialized.length > 220
    ? `${serialized.slice(0, 217)}...`
    : serialized;
}

export function formatAgentToolEvent(
  event: AgentLoopEvent,
  theme: AppTheme,
): string | null {
  if (event.type === "tool-start") {
    return `\n${theme.success("●")} ${theme.accent(event.call.name)} ${theme.muted(compactArguments(event.call.arguments))}\n`;
  }

  if (event.type === "tool-error") {
    return `${theme.danger("×")} ${event.call.name} · ${event.durationMs}ms\n  ${event.error}\n`;
  }

  if (event.type !== "tool-end") {
    return null;
  }

  if (isWebSearchResult(event.output)) {
    return [
      `${theme.success("●")} ${theme.accent(event.call.name)} · ${theme.muted(`${event.durationMs}ms`)}`,
      `  ${theme.muted("搜索引擎:")} ${event.output.providerId}`,
      `  ${theme.muted("查询:")} ${event.output.query}`,
      `  ${theme.muted("结果:")} ${event.output.results.length}${event.output.filteredCount > 0 ? `, filtered ${event.output.filteredCount}` : ""}`,
      "",
    ].join("\n");
  }

  if (isWebFetchResult(event.output)) {
    return [
      `${theme.success("●")} ${theme.accent(event.call.name)} · ${theme.muted(`${event.durationMs}ms`)}`,
      `  ${theme.muted("页面:")} ${event.output.title || event.output.url}`,
      `  ${theme.muted("URL:")} ${event.output.url}`,
      `  ${theme.muted("正文:")} ${event.output.totalCharacters} chars${event.output.truncated ? ", truncated" : ""}`,
      "",
    ].join("\n");
  }

  if (isWebFetchFailure(event.output)) {
    const attempts = event.output.attempts
      .map((attempt) => `${attempt.providerId}: ${attempt.error}`)
      .join("; ");
    return [
      `${theme.warning("!")} ${theme.accent(event.call.name)} · ${theme.muted(`${event.durationMs}ms`)}`,
      `  ${theme.muted("URL:")} ${event.output.url}`,
      `  ${theme.danger(event.output.error)}`,
      ...(attempts.length === 0 ? [] : [`  ${theme.muted("attempts:")} ${attempts}`]),
      `  ${theme.muted(event.output.suggestion)}`,
      "",
    ].join("\n");
  }

  return `${theme.success("✓")} ${event.call.name} · ${theme.muted(`${event.durationMs}ms`)}\n`;
}
