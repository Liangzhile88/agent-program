import { describe, expect, it } from "vitest";

import { formatAgentToolEvent } from "../../src/app/tool-events.js";
import { createTheme } from "../../src/app/tui/theme.js";

const theme = createTheme(false);

describe("formatAgentToolEvent", () => {
  it("renders tool progress as compact lines without panels", () => {
    const call = {
      id: "call-1",
      name: "web-search",
      arguments: { query: "沙虫酸奶" },
    };
    const start = formatAgentToolEvent(
      { type: "tool-start", step: 1, call },
      theme,
    );
    const end = formatAgentToolEvent(
      {
        type: "tool-end",
        step: 1,
        call,
        durationMs: 339,
        output: {
          providerId: "deepseek",
          query: "沙虫酸奶",
          results: [],
          filteredCount: 0,
        },
      },
      theme,
    );

    expect(start).toContain("web-search");
    expect(start).toContain("沙虫酸奶");
    expect(end).toContain("web-search");
    expect(end).toContain("0 results");
    expect(end).toContain("339ms");

    for (const line of [start, end]) {
      expect(line).not.toContain("╭");
      expect(line).not.toContain("│");
    }
  });

  it("shows the selected search engine in the activity feed", () => {
    const output = formatAgentToolEvent(
      {
        type: "tool-end",
        step: 1,
        call: {
          id: "call-search",
          name: "web-search",
          arguments: { query: "TypeScript agent" },
        },
        durationMs: 240,
        output: {
          providerId: "serper",
          query: "TypeScript agent",
          results: [],
          filteredCount: 0,
        },
      },
      theme,
    );

    expect(output).toContain("SERPER");
    expect(output).toContain("0 results");
  });

  it("formats web-assets failures without treating them as web-fetch", () => {
    const output = formatAgentToolEvent(
      {
        type: "tool-end",
        step: 1,
        call: {
          id: "call-1",
          name: "web-assets",
          arguments: { url: "https://unsplash.com/photos/baby" },
        },
        durationMs: 120,
        output: {
          ok: false,
          sourceUrl: "https://unsplash.com/photos/baby",
          error: "HTTP 401",
        },
      },
      theme,
    );

    expect(output).toContain("web-assets");
    expect(output).toContain("HTTP 401");
  });

  it("renders budget stops as a single status line", () => {
    const line = formatAgentToolEvent(
      {
        type: "budget-exhausted",
        code: "max_tokens",
        message: "Agent dsh 超过 Token 预算：200000",
        step: 3,
        toolCalls: 2,
        usage: null,
      },
      theme,
    );

    expect(line).toContain("预算耗尽");
    expect(line).toContain("200000");
    expect(line).not.toContain("╭");
  });

  it("shows when the agent stops searching to finalize an answer", () => {
    const line = formatAgentToolEvent(
      {
        type: "finalization-start",
        reason: "连续搜索没有新结果。",
        step: 4,
        toolCalls: 3,
      },
      theme,
    );

    expect(line).toContain("整理回答");
    expect(line).toContain("连续搜索没有新结果");
    expect(line).not.toContain("╭");
  });
});
