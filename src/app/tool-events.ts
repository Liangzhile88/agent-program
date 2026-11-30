import type { AgentLoopEvent } from "../core/agent-loop/index.js";
import type {
  WebFetchToolSuccess,
  WebFetchToolResult,
  WebAssetsResult,
  WebImageSearchResult,
  WebSearchToolResult,
} from "../plugins/web/index.js";
import { panel } from "./tui/layout.js";
import { hyperlink } from "./tui/links.js";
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

function providerTag(theme: AppTheme, providerId: string): string {
  const labels: Readonly<Record<string, string>> = {
    deepseek: "DEEPSEEK",
    serper: "SERPER",
    tavily: "TAVILY",
    auto: "AUTO ROUTER",
  };

  return theme.info(labels[providerId] ?? providerId.toUpperCase());
}

function eventField(
  theme: AppTheme,
  label: string,
  value: string,
): string {
  return `${theme.muted(label.padEnd(10))}${value}`;
}

function toolPanel(
  theme: AppTheme,
  name: string,
  rows: readonly string[],
  state: "normal" | "error" = "normal",
): string {
  return panel(theme, `TOOL  /  ${name.toUpperCase()}`, rows, {
    borderColor: state === "error" ? theme.danger : theme.info,
    titleColor: state === "error" ? theme.danger : theme.info,
  });
}

export function formatAgentToolEvent(
  event: AgentLoopEvent,
  theme: AppTheme,
): string | null {
  if (event.type === "tool-start") {
    return `\n${toolPanel(
      theme,
      event.call.name,
      [
        eventField(
          theme,
          "STATUS",
          `${theme.warning("● RUNNING")}  ${theme.muted(compactArguments(event.call.arguments))}`,
        ),
      ],
    )}\n`;
  }

  if (event.type === "tool-error") {
    return `${toolPanel(
      theme,
      event.call.name,
      [
        eventField(
          theme,
          "STATUS",
          `${theme.danger("× FAILED")}  ${theme.muted(`${event.durationMs}ms`)}`,
        ),
        eventField(theme, "ERROR", theme.danger(event.error)),
      ],
      "error",
    )}\n`;
  }

  if (event.type !== "tool-end") {
    return null;
  }

  if (isWebSearchResult(event.output)) {
    return `${toolPanel(theme, event.call.name, [
      eventField(
        theme,
        "STATUS",
        `${theme.success("● COMPLETE")}  ${theme.muted(`${event.durationMs}ms`)}`,
      ),
      eventField(
        theme,
        "ENGINE",
        providerTag(theme, event.output.providerId),
      ),
      eventField(theme, "QUERY", event.output.query),
      eventField(
        theme,
        "RESULTS",
        `${event.output.results.length}${event.output.filteredCount > 0 ? theme.muted(`  ·  filtered ${event.output.filteredCount}`) : ""}`,
      ),
    ])}\n`;
  }

  if (isWebFetchResult(event.output)) {
    return `${toolPanel(theme, event.call.name, [
      eventField(
        theme,
        "STATUS",
        `${theme.success("● COMPLETE")}  ${theme.muted(`${event.durationMs}ms`)}`,
      ),
      eventField(
        theme,
        "ENGINE",
        providerTag(theme, event.output.providerId),
      ),
      eventField(theme, "PAGE", event.output.title || event.output.url),
      eventField(
        theme,
        "URL",
        hyperlink(event.output.url, event.output.url, theme.info),
      ),
      eventField(
        theme,
        "CONTENT",
        `${event.output.totalCharacters} chars${event.output.truncated ? theme.warning("  ·  truncated") : ""}`,
      ),
    ])}\n`;
  }

  if (isWebFetchFailure(event.output)) {
    const attempts = event.output.attempts
      .map(
        (attempt) =>
          `${providerTag(theme, attempt.providerId)}: ${attempt.error}`,
      )
      .join("; ");
    return `${toolPanel(
      theme,
      event.call.name,
      [
        eventField(
          theme,
          "STATUS",
          `${theme.danger("× FAILED")}  ${theme.muted(`${event.durationMs}ms`)}`,
        ),
        eventField(
          theme,
          "URL",
          hyperlink(event.output.url, event.output.url, theme.info),
        ),
        eventField(theme, "ERROR", theme.danger(event.output.error)),
        ...(attempts.length === 0
          ? []
          : [eventField(theme, "ATTEMPTS", attempts)]),
        eventField(theme, "NEXT", theme.muted(event.output.suggestion)),
      ],
      "error",
    )}\n`;
  }

  if (isWebAssetsResult(event.output)) {
    if (!event.output.ok) {
      return `${toolPanel(
        theme,
        event.call.name,
        [
          eventField(
            theme,
            "STATUS",
            `${theme.danger("× FAILED")}  ${theme.muted(`${event.durationMs}ms`)}`,
          ),
          eventField(
            theme,
            "SOURCE",
            hyperlink(event.output.sourceUrl, event.output.sourceUrl, theme.info),
          ),
          eventField(theme, "ERROR", theme.danger(event.output.error)),
        ],
        "error",
      )}\n`;
    }

    const preview = event.output.images
      .slice(0, 5)
      .map(
        (image) =>
          `  ${theme.info("↳")} ${hyperlink(image.url, image.url, theme.info)}`,
      );
    return `${toolPanel(theme, event.call.name, [
      eventField(
        theme,
        "STATUS",
        `${theme.success("● COMPLETE")}  ${theme.muted(`${event.durationMs}ms`)}`,
      ),
      eventField(
        theme,
        "SOURCE",
        hyperlink(event.output.sourceUrl, event.output.sourceUrl, theme.info),
      ),
      eventField(
        theme,
        "IMAGES",
        `${event.output.images.length}${event.output.skipped > 0 ? theme.muted(`  ·  skipped ${event.output.skipped}`) : ""}`,
      ),
      ...preview,
    ])}\n`;
  }

  if (isWebImageSearchResult(event.output)) {
    if (!event.output.ok) {
      const attempts = event.output.attempts
        .map(
          (attempt) =>
            `${providerTag(theme, attempt.providerId)}: ${attempt.error}`,
        )
        .join("; ");
      return `${toolPanel(
        theme,
        event.call.name,
        [
          eventField(
            theme,
            "STATUS",
            `${theme.danger("× EMPTY")}  ${theme.muted(`${event.durationMs}ms`)}`,
          ),
          eventField(theme, "QUERY", event.output.query),
          eventField(
            theme,
            "RESULT",
            theme.danger("没有找到可用图片"),
          ),
          ...(attempts.length === 0
            ? []
            : [eventField(theme, "ENGINES", attempts)]),
        ],
        "error",
      )}\n`;
    }
    const preview = event.output.images
      .slice(0, 5)
      .map(
        (image) =>
          `  ${theme.info("↳")} ${hyperlink(image.imageUrl, image.imageUrl, theme.info)}`,
      );
    const providerIds = [
      ...new Set(event.output.images.map((image) => image.providerId)),
    ];
    return `${toolPanel(theme, event.call.name, [
      eventField(
        theme,
        "STATUS",
        `${theme.success("● COMPLETE")}  ${theme.muted(`${event.durationMs}ms`)}`,
      ),
      eventField(
        theme,
        "ENGINES",
        providerIds.map((providerId) => providerTag(theme, providerId)).join(" · "),
      ),
      eventField(theme, "QUERY", event.output.query),
      eventField(theme, "IMAGES", String(event.output.images.length)),
      ...preview,
    ])}\n`;
  }

  return `${toolPanel(theme, event.call.name, [
    eventField(
      theme,
      "STATUS",
      `${theme.success("● COMPLETE")}  ${theme.muted(`${event.durationMs}ms`)}`,
    ),
  ])}\n`;
}
