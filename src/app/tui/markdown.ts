import {
  padVisible,
  panel,
  stripAnsi,
  visibleWidth,
  wrapAnsi,
} from "./layout.js";
import { hyperlink } from "./links.js";
import type { AppTheme } from "./theme.js";

const INLINE_PATTERN =
  /(!\[[^\]\n]*\]\([^) \n]+\)|`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^) \n]+\)|https?:\/\/[^\s<>|]+)/gu;

function renderInline(theme: AppTheme, value: string): string {
  return value
    .split(INLINE_PATTERN)
    .map((part) => {
      if (part.startsWith("`") && part.endsWith("`")) {
        return theme.accent(part.slice(1, -1));
      }

      if (part.startsWith("**") && part.endsWith("**")) {
        return theme.bold(theme.info(part.slice(2, -2)));
      }

      if (part.startsWith("![") && part.endsWith(")")) {
        const match = /^!\[([^\]]*)\]\(([^)]+)\)$/u.exec(part);
        return match === null
          ? part
          : `${theme.muted(match[1] || "image")} ${hyperlink(match[2] ?? "", match[2] ?? "", theme.info)}`;
      }

      if (part.startsWith("[") && part.endsWith(")")) {
        const match = /^\[([^\]]+)\]\(([^)]+)\)$/u.exec(part);
        return match === null
          ? part
          : `${hyperlink(match[2] ?? "", match[1] ?? "", theme.info)} ${theme.muted(match[2] ?? "")}`;
      }

      if (/^https?:\/\//u.test(part)) {
        const match = /^(https?:\/\/.*?)([),.;!?，。；！？]*)$/u.exec(part);
        const target = match?.[1] ?? part;
        return `${hyperlink(target, target, theme.info)}${match?.[2] ?? ""}`;
      }

      return part;
    })
    .join("");
}

function plainInline(value: string): string {
  return stripAnsi(
    value
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/gu, "$1 $2")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/gu, "$1 $2")
      .replace(/`([^`]+)`/gu, "$1")
      .replace(/\*\*([^*]+)\*\*/gu, "$1"),
  );
}

function splitTableRow(line: string): string[] {
  let source = line.trim();

  if (source.startsWith("|")) {
    source = source.slice(1);
  }
  if (source.endsWith("|")) {
    source = source.slice(0, -1);
  }

  const cells: string[] = [];
  let current = "";
  let inCode = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];

    if (character === "\\" && source[index + 1] === "|") {
      current += "|";
      index += 1;
      continue;
    }

    if (character === "`") {
      inCode = !inCode;
      current += character;
      continue;
    }

    if (character === "|" && !inCode) {
      cells.push(current.trim());
      current = "";
      continue;
    }

    current += character;
  }

  cells.push(current.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line);
  return (
    cells.length > 0 &&
    cells.every((cell) => /^:?-{3,}:?$/u.test(cell))
  );
}

function tableCellLines(
  theme: AppTheme,
  value: string,
  width: number,
  header: boolean,
): string[] {
  const rendered = header
    ? theme.bold(theme.info(plainInline(value)))
    : renderInline(theme, value);
  const styled = rendered;
  return wrapAnsi(styled, width);
}

function allocateColumnWidths(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  availableWidth: number,
): number[] {
  const natural = headers.map((header, columnIndex) => {
    const values = [
      plainInline(header),
      ...rows.map((row) => plainInline(row[columnIndex] ?? "")),
    ];
    return Math.max(4, ...values.map((value) => visibleWidth(value)));
  });
  const minimum = headers.map(() => 4);
  const widths = natural.map((value, index) =>
    Math.min(value, Math.max(minimum[index] ?? 4, availableWidth)),
  );

  while (
    widths.reduce((total, value) => total + value, 0) > availableWidth
  ) {
    let widestIndex = -1;
    let widestValue = -1;

    for (let index = 0; index < widths.length; index += 1) {
      const value = widths[index] ?? 0;
      if (value > (minimum[index] ?? 4) && value > widestValue) {
        widestIndex = index;
        widestValue = value;
      }
    }

    if (widestIndex < 0) {
      break;
    }

    widths[widestIndex] = widestValue - 1;
  }

  return widths;
}

function renderTable(
  theme: AppTheme,
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  maximumWidth: number,
): string[] {
  const columnCount = headers.length;

  if (columnCount === 0) {
    return [];
  }

  const overhead = columnCount * 3 + 1;
  const availableWidth = maximumWidth - overhead;

  if (availableWidth < columnCount * 4) {
    return rows.flatMap((row) =>
      wrapAnsi(
        theme.muted("│ ") + renderInline(theme, row.join(" · ")),
        maximumWidth,
      ),
    );
  }

  const widths = allocateColumnWidths(headers, rows, availableWidth);
  const border = theme.info;
  const line = (left: string, middle: string, right: string): string =>
    border(
      `${left}${widths.map((width) => "─".repeat(width + 2)).join(middle)}${right}`,
    );
  const output = [line("┌", "┬", "┐")];

  const renderRow = (
    cells: readonly string[],
    header: boolean,
  ): void => {
    const wrapped = widths.map((width, index) =>
      tableCellLines(
        theme,
        cells[index] ?? "",
        width,
        header,
      ),
    );
    const height = Math.max(...wrapped.map((cell) => cell.length));

    for (let rowIndex = 0; rowIndex < height; rowIndex += 1) {
      output.push(
        `${border("│")} ${wrapped
          .map((cell, index) =>
            padVisible(cell[rowIndex] ?? "", widths[index] ?? 4),
          )
          .join(` ${border("│")} `)} ${border("│")}`,
      );
    }
  };

  renderRow(headers, true);
  output.push(line("├", "┼", "┤"));

  rows.forEach((row, rowIndex) => {
    renderRow(row, false);
    if (rowIndex < rows.length - 1) {
      output.push(line("├", "┼", "┤"));
    }
  });

  output.push(line("└", "┴", "┘"));
  return output;
}

function listLines(
  theme: AppTheme,
  marker: string,
  content: string,
  maximumWidth: number,
): string[] {
  const rendered = renderInline(theme, content);
  const wrapped = wrapAnsi(rendered, Math.max(1, maximumWidth - 4));
  return wrapped.map((line, index) =>
    index === 0
      ? `  ${theme.info(marker)} ${line}`
      : `    ${line}`,
  );
}

export function renderMarkdown(
  markdown: string,
  theme: AppTheme,
  maximumWidth: number,
): string {
  const width = Math.max(20, maximumWidth);
  const lines = markdown.replace(/\r\n?/gu, "\n").split("\n");
  const output: string[] = [];
  let index = 0;

  const pushBlank = (): void => {
    if (output.length > 0 && output[output.length - 1] !== "") {
      output.push("");
    }
  };

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const nextLine = lines[index + 1] ?? "";

    if (line.trim().length === 0) {
      pushBlank();
      index += 1;
      continue;
    }

    const fence = /^```([^\s`]*)\s*$/u.exec(line);
    if (fence !== null) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/u.test(lines[index] ?? "")) {
        code.push(lines[index] ?? "");
        index += 1;
      }
      index += 1;
      const codeRows = code.flatMap((codeLine) =>
        codeLine.length === 0
          ? [""]
          : wrapAnsi(codeLine, Math.max(4, width - 4)),
      );
      pushBlank();
      output.push(
        panel(
          theme,
          fence[1]?.toUpperCase() || "CODE",
          codeRows,
          {
            borderColor: theme.info,
            titleColor: theme.info,
            width,
          },
        ),
      );
      pushBlank();
      continue;
    }

    if (
      line.trim().startsWith("|") &&
      isTableSeparator(nextLine)
    ) {
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      index += 2;

      while (
        index < lines.length &&
        (lines[index] ?? "").trim().startsWith("|")
      ) {
        rows.push(splitTableRow(lines[index] ?? ""));
        index += 1;
      }

      pushBlank();
      output.push(...renderTable(theme, headers, rows, width));
      pushBlank();
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/u.exec(line);
    if (heading !== null) {
      pushBlank();
      const marker = (heading[1]?.length ?? 1) <= 2 ? "◆" : "›";
      output.push(
        `${theme.info(marker)} ${theme.bold(theme.info(plainInline(heading[2] ?? "")))}`,
      );
      output.push(theme.info("─".repeat(width)));
      pushBlank();
      index += 1;
      continue;
    }

    const emphasized = /^\*\*([^*]+)\*\*\s*$/u.exec(line.trim());
    if (emphasized !== null) {
      pushBlank();
      output.push(
        `${theme.info("▌")} ${theme.bold(theme.info(emphasized[1] ?? ""))}`,
      );
      pushBlank();
      index += 1;
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.+)$/u.exec(line);
    if (bullet !== null) {
      output.push(
        ...listLines(theme, "•", bullet[1] ?? "", width),
      );
      index += 1;
      continue;
    }

    const numbered = /^\s*(\d+)[.)]\s+(.+)$/u.exec(line);
    if (numbered !== null) {
      output.push(
        ...listLines(
          theme,
          `${numbered[1]}.`,
          numbered[2] ?? "",
          width,
        ),
      );
      index += 1;
      continue;
    }

    const quote = /^\s*>\s?(.*)$/u.exec(line);
    if (quote !== null) {
      const wrapped = wrapAnsi(
        renderInline(theme, quote[1] ?? ""),
        Math.max(1, width - 2),
      );
      output.push(
        ...wrapped.map(
          (quoteLine) => `${theme.info("┃")} ${quoteLine}`,
        ),
      );
      index += 1;
      continue;
    }

    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/u.test(line)) {
      pushBlank();
      output.push(theme.info("─".repeat(width)));
      pushBlank();
      index += 1;
      continue;
    }

    output.push(
      ...wrapAnsi(renderInline(theme, line), width),
    );
    index += 1;
  }

  while (output[0] === "") {
    output.shift();
  }
  while (output[output.length - 1] === "") {
    output.pop();
  }

  return output.join("\n");
}
