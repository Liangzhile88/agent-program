import type { AgentLoopEvent } from "../core/agent-loop/index.js";
import type {
  WebFetchToolSuccess,
  WebFetchToolResult,
  WebAssetsResult,
  WebImageSearchResult,
  WebSearchToolResult,
} from "../plugins/web/index.js";
import { hyperlink } from "./tui/links.js";
import { viewWidth, wrapAnsi } from "./tui/layout.js";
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
  return (
    result.ok === false &&
    typeof result.url === "string" &&
    typeof result.error === "string" &&
    Array.isArray(result.attempts) &&
    typeof result.suggestion === "string"
  );
}

function isWebAssetsResult(value: unknown): value is WebAssetsResult {
  if (value === null || typeof value !== "object") {
    return false;
  }

  const result = value as Record<string, unknown>;
  return (
    typeof result.ok === "boolean" &&
    typeof result.sourceUrl === "string" &&
    (result.ok === false || Array.isArray(result.images))
  );
}

function isWebImageSearchResult(
  value: unknown,
): value is WebImageSearchResult {
  if (value === null || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  return (
    typeof result.ok === "boolean" &&
    typeof result.query === "string" &&
    Array.isArray(result.images) &&
    Array.isArray(result.attempts)
  );
}

function compactArguments(value: Readonly<Record<string, unknown>>): string {
  const serialized = JSON.stringify(value);
  return serialized.length > 220
    ? `${serialized.slice(0, 217)}...`
    : serialized;
}

function argumentSummary(
  value: Readonly<Record<string, unknown>>,
): string {
  if (typeof value.query === "string" && value.query.trim().length > 0) {
    return value.query.trim();
  }

  if (typeof value.url === "string" && value.url.trim().length > 0) {
    return value.url.trim();
  }

  return compactArguments(value);
}

function providerTag(theme: AppTheme, providerId: string): string {
  const labels: Readonly<Record<string, string>> = {
    deepseek: "DEEPSEEK",
    serper: "SERPER",
    tavily: "TAVILY",
    firecrawl: "FIRECRAWL",
    auto: "AUTO ROUTER",
  };

  return theme.info(labels[providerId] ?? providerId.toUpperCase());
}

function statusLine(
  theme: AppTheme,
  marker: string,
  label: string,
  detail: string,
): string {
  const content = `${marker} ${theme.info(label)}${detail.length === 0 ? "" : `  ${detail}`}`;
  const wrapped = wrapAnsi(content, Math.max(20, viewWidth() - 4));
  return wrapped
    .map((line, index) => (index === 0 ? `  ${line}` : `    ${line}`))
    .join("\n");
}

export function formatAgentToolEvent(
  event: AgentLoopEvent,
  theme: AppTheme,
): string | null {
  if (event.type === "tool-start") {
    const summary = argumentSummary(event.call.arguments);
    return `${statusLine(
      theme,
      theme.warning("◐"),
      event.call.name,
      summary.length === 0 ? "" : theme.muted(summary),
    )}\n`;
  }

  if (event.type === "tool-error") {
    return `${statusLine(
      theme,
      theme.danger("×"),
      event.call.name,
      `${theme.muted(`${event.durationMs}ms`)}  ${theme.danger(event.error)}`,
    )}\n`;
  }

  if (event.type === "budget-exhausted") {
    return `${statusLine(
      theme,
      theme.warning("!"),
      "预算耗尽",
      `${event.message}${theme.muted(`（${event.code}）`)}`,
    )}\n`;
  }

  if (event.type === "finalization-start") {
    return `${statusLine(
      theme,
      theme.warning("◎"),
      "整理回答",
      `${event.reason}  ${theme.muted(`· ${event.toolCalls} tool calls`)}`,
    )}\n`;
  }

  if (event.type !== "tool-end") {
    return null;
  }

  if (isWebSearchResult(event.output)) {
    const filtered =
      event.output.filteredCount > 0
        ? ` · filtered ${event.output.filteredCount}`
        : "";
    return `${statusLine(
      theme,
      theme.success("✓"),
      event.call.name,
      `${providerTag(theme, event.output.providerId)}  ${theme.muted(`· ${event.output.results.length} results${filtered} · ${event.durationMs}ms`)}`,
    )}\n`;
  }

  if (isWebFetchResult(event.output)) {
    const label = event.output.title || event.output.url;
    const truncated = event.output.truncated ? " · truncated" : "";
    return `${statusLine(
      theme,
      theme.success("✓"),
      event.call.name,
      `${hyperlink(event.output.url, label, theme.info)}  ${theme.muted(`· ${event.output.totalCharacters} chars${truncated} · ${event.durationMs}ms`)}`,
    )}\n`;
  }

  if (isWebFetchFailure(event.output)) {
    return `${statusLine(
      theme,
      theme.danger("×"),
      event.call.name,
      `${theme.danger(event.output.error)}  ${theme.muted(`· ${event.durationMs}ms`)}`,
    )}\n`;
  }

  if (isWebAssetsResult(event.output)) {
    if (!event.output.ok) {
      return `${statusLine(
        theme,
        theme.danger("×"),
        event.call.name,
        `${theme.danger(event.output.error)}  ${theme.muted(`· ${event.durationMs}ms`)}`,
      )}\n`;
    }

    return `${statusLine(
      theme,
      theme.success("✓"),
      event.call.name,
      theme.muted(
        `· ${event.output.images.length} images${event.output.skipped > 0 ? ` · skipped ${event.output.skipped}` : ""} · ${event.durationMs}ms`,
      ),
    )}\n`;
  }

  if (isWebImageSearchResult(event.output)) {
    if (!event.output.ok) {
      return `${statusLine(
        theme,
        theme.danger("×"),
        event.call.name,
        `${theme.danger("没有找到可用图片")}  ${theme.muted(`· ${event.durationMs}ms`)}`,
      )}\n`;
    }

    const providerIds = [
      ...new Set(event.output.images.map((image) => image.providerId)),
    ];
    return `${statusLine(
      theme,
      theme.success("✓"),
      event.call.name,
      `${providerIds.map((providerId) => providerTag(theme, providerId)).join(" · ")}  ${theme.muted(`· ${event.output.images.length} images · ${event.durationMs}ms`)}`,
    )}\n`;
  }

  return `${statusLine(
    theme,
    theme.success("✓"),
    event.call.name,
    theme.muted(`${event.durationMs}ms`),
  )}\n`;
}
