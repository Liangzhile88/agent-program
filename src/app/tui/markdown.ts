import {
  panel,
  stripAnsi,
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

function renderTableAsList(
  theme: AppTheme,
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  maximumWidth: number,
): string[] {
  const columnCount = headers.length;

  if (columnCount === 0) {
    return [];
  }

  if (columnCount === 1) {
    return rows.flatMap((row) => {
      const wrapped = wrapAnsi(
        renderInline(theme, row[0] ?? ""),
        Math.max(1, maximumWidth - 4),
      );
      return wrapped.map((line, index) =>
        index === 0
          ? `  ${theme.info("•")} ${line}`
          : `    ${line}`,
      );
    });
  }

  if (columnCount === 2) {
    return rows.flatMap((row) => {
      const key = row[0]?.trim() || headers[0] || "项目";
      const value = row[1] ?? "";
      const content = `${theme.bold(theme.info(plainInline(key)))}${theme.muted("：")}${renderInline(theme, value)}`;
      const wrapped = wrapAnsi(content, Math.max(1, maximumWidth - 4));
      return wrapped.map((line, index) =>
        index === 0
          ? `  ${theme.info("•")} ${line}`
          : `    ${line}`,
      );
    });
  }

  return rows.flatMap((row) => {
    const output: string[] = [];
    const firstLabel = headers[0]?.trim() || "项目";
    const title = `${theme.muted(`${plainInline(firstLabel)}：`)}${renderInline(theme, row[0] ?? "")}`;
    const titleLines = wrapAnsi(title, Math.max(1, maximumWidth - 4));

    titleLines.forEach((line, index) => {
      output.push(
        index === 0
          ? `  ${theme.info("•")} ${line}`
          : `    ${line}`,
      );
    });

    for (let columnIndex = 1; columnIndex < columnCount; columnIndex += 1) {
      const label = headers[columnIndex] || `第 ${columnIndex + 1} 列`;
      const content = `${theme.muted(`${plainInline(label)}：`)}${renderInline(theme, row[columnIndex] ?? "")}`;
      const wrapped = wrapAnsi(content, Math.max(1, maximumWidth - 6));
      output.push(
        ...wrapped.map((line) => `      ${line}`),
      );
    }

    return output;
  });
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
      output.push(...renderTableAsList(theme, headers, rows, width));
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
