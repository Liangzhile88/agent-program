import { describe, expect, it } from "vitest";

import { visibleWidth } from "../../src/app/tui/layout.js";
import { renderMarkdown } from "../../src/app/tui/markdown.js";
import { createTheme } from "../../src/app/tui/theme.js";

describe("renderMarkdown", () => {
  it("renders headings, bold labels, lists and a terminal table", () => {
    const rendered = renderMarkdown(
      [
        "## 事件概览",
        "",
        "**核心事实**",
        "",
        "- 第一条",
        "- 第二条",
        "",
        "| 层级 | 内容 |",
        "| --- | --- |",
        "| 已确认 | 有直接证据 |",
        "| 未知 | 暂无公开信息 |",
      ].join("\n"),
      createTheme(false),
      60,
    );

    expect(rendered).toContain("◆ 事件概览");
    expect(rendered).toContain("▌ 核心事实");
    expect(rendered).toContain("• 第一条");
    expect(rendered).toContain("┌");
    expect(rendered).toContain("┬");
    expect(rendered).toContain("已确认");
    expect(rendered).not.toContain("| --- |");
    expect(rendered).not.toContain("**");
  });

  it("keeps table and code-block lines inside the available width", () => {
    const rendered = renderMarkdown(
      [
        "| 类型 | 很长的说明文字 |",
        "| --- | --- |",
        "| 证据 | 这是一段需要自动换行的中文说明，确保表格不会超出终端宽度 |",
        "",
        "```ts",
        "const result = searchVeryLongFunctionName(argumentOne, argumentTwo);",
        "```",
      ].join("\n"),
      createTheme(false),
      40,
    );

    for (const line of rendered.split("\n")) {
      expect(visibleWidth(line)).toBeLessThanOrEqual(40);
    }
  });
});
