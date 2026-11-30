import { describe, expect, it } from "vitest";

import {
  extractHttpLinks,
  hyperlink,
  sanitizeHyperlinkTarget,
} from "../../src/app/tui/links.js";
import {
  visibleWidth,
  wrapAnsi,
} from "../../src/app/tui/layout.js";
import { renderMarkdown } from "../../src/app/tui/markdown.js";
import { createTheme } from "../../src/app/tui/theme.js";

describe("terminal hyperlinks", () => {
  it("rejects unsupported URL schemes and strips control characters", () => {
    expect(sanitizeHyperlinkTarget("javascript:alert(1)")).toBeNull();
    const sanitized = sanitizeHyperlinkTarget(
      "https://example.com/a\u001b]8;;evil",
    );
    expect(sanitized).not.toContain("\u001b");
    expect(sanitized).toMatch(/^https:\/\/example\.com\/a/u);
  });

  it("emits OSC 8 hyperlinks without changing visible label width", () => {
    const linked = hyperlink(
      "https://example.com/path",
      "打开页面",
    );

    expect(linked).toContain("\u001b]8;;https://example.com/path\u001b\\");
    expect(visibleWidth(linked)).toBe(8);
  });

  it("keeps OSC 8 targets across wrapped link lines", () => {
    const linked = hyperlink(
      "https://example.com/very/long/path",
      "https://example.com/very/long/path",
    );
    const lines = wrapAnsi(linked, 12);
    const combined = lines.join("\n");

    expect(lines.length).toBeGreaterThan(1);
    expect(combined.match(/\u001b\]8;;https:\/\/example\.com\/very\/long\/path\u001b\\/gu))
      .toHaveLength(lines.length);
    lines.forEach((line) => {
      expect(visibleWidth(line)).toBeLessThanOrEqual(12);
    });
  });

  it("creates clickable Markdown and bare URLs", () => {
    const rendered = renderMarkdown(
      "[官方文档](https://example.com/docs)\n\nhttps://example.com/raw",
      createTheme(false),
      60,
    );

    expect(rendered).toContain(
      "\u001b]8;;https://example.com/docs\u001b\\",
    );
    expect(rendered).toContain(
      "\u001b]8;;https://example.com/raw\u001b\\",
    );
  });

  it("extracts unique plain-URL fallbacks from Markdown", () => {
    expect(
      extractHttpLinks(
        "[文档](https://example.com/docs)，以及 https://example.com/raw。 https://example.com/docs",
      ),
    ).toEqual([
      "https://example.com/docs",
      "https://example.com/raw",
    ]);
  });
});
