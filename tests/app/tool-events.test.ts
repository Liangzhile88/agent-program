import { describe, expect, it } from "vitest";

import { formatAgentToolEvent } from "../../src/app/tool-events.js";
import { createTheme } from "../../src/app/tui/theme.js";

describe("formatAgentToolEvent", () => {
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
      createTheme(false),
    );

    expect(output).toContain("ENGINE");
    expect(output).toContain("SERPER");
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
      createTheme(false),
    );

    expect(output).toContain("WEB-ASSETS");
    expect(output).toContain("HTTP 401");
  });
});
