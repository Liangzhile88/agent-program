import { describe, expect, it } from "vitest";

import { visibleWidth } from "../../src/app/tui/layout.js";
import { renderMarkdown } from "../../src/app/tui/markdown.js";
import { createTheme } from "../../src/app/tui/theme.js";

describe("renderMarkdown", () => {
  it("renders headings, labels and table rows as a clear list", () => {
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
    expect(rendered).toContain("• 已确认：有直接证据");
    expect(rendered).toContain("• 未知：暂无公开信息");
    expect(rendered).not.toContain("┌");
    expect(rendered).not.toContain("┬");
    expect(rendered).not.toContain("| --- |");
    expect(rendered).not.toContain("**");
  });

  it("keeps the first column header when converting wide tables", () => {
    const rendered = renderMarkdown(
      [
        "| 时间 | 事件 | 影响 |",
        "| --- | --- | --- |",
        "| 2024年 | 发布 | 增长 |",
      ].join("\n"),
      createTheme(false),
      60,
    );

    expect(rendered).toContain("• 时间：2024年");
    expect(rendered).toContain("事件：发布");
    expect(rendered).toContain("影响：增长");
  });

  it("keeps converted lists and code blocks inside the available width", () => {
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
