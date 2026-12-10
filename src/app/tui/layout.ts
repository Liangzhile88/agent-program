import type { AppTheme } from "./theme.js";

const ANSI_PATTERN =
  /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\]8;;[^\u0007\u001b]*(?:\u0007|\u001b\\)/gu;
const TOKEN_PATTERN =
  /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\]8;;[^\u0007\u001b]*(?:\u0007|\u001b\\)|[\s\S]/gu;
const RESET = "\u001b[0m";
const HYPERLINK_CLOSE = "\u001b]8;;\u001b\\";
const HYPERLINK_PATTERN =
  /^\u001b\]8;;([^\u0007\u001b]*)(?:\u0007|\u001b\\)$/u;

export function terminalWidth(): number {
  return Math.max(40, Math.min(process.stdout.columns ?? 100, 140));
}

export const VIEW_MAX_WIDTH = 88;

export function viewWidth(): number {
  return Math.min(terminalWidth(), VIEW_MAX_WIDTH);
}

export function stripAnsi(value: string): string {
  return value.replace(ANSI_PATTERN, "");
}

function characterWidth(character: string): number {
  const codePoint = character.codePointAt(0) ?? 0;

  if (
    codePoint === 0 ||
    codePoint < 32 ||
    (codePoint >= 0x7f && codePoint < 0xa0) ||
    (codePoint >= 0x0300 && codePoint <= 0x036f)
  ) {
    return 0;
  }

  if (
    codePoint >= 0x1100 &&
    (codePoint <= 0x115f ||
      codePoint === 0x2329 ||
      codePoint === 0x232a ||
      (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
      (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
      (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
      (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
      (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
      (codePoint >= 0xff00 && codePoint <= 0xff60) ||
      (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
      (codePoint >= 0x1f300 && codePoint <= 0x1faff) ||
      (codePoint >= 0x20000 && codePoint <= 0x3fffd))
  ) {
    return 2;
  }

  return 1;
}

export function visibleWidth(value: string): number {
  return Array.from(stripAnsi(value)).reduce(
    (width, character) => width + characterWidth(character),
    0,
  );
}

export function truncateVisible(value: string, maximumWidth: number): string {
  if (visibleWidth(value) <= maximumWidth) {
    return value;
  }

  const targetWidth = Math.max(0, maximumWidth - 1);
  let result = "";
  let width = 0;
  let hasAnsi = false;
  let openHyperlink = "";
  const tokens = value.match(TOKEN_PATTERN) ?? [];

  for (const token of tokens) {
    if (token.startsWith("\u001b[")) {
      result += token;
      hasAnsi = true;
      continue;
    }

    if (token.startsWith("\u001b]8;;")) {
      const hyperlinkMatch = HYPERLINK_PATTERN.exec(token);
      result += token;
      openHyperlink = hyperlinkMatch?.[1] ? token : "";
      continue;
    }

    const tokenWidth = characterWidth(token);

    if (width + tokenWidth > targetWidth) {
      break;
    }

    result += token;
    width += tokenWidth;
  }

  return `${result}${openHyperlink === "" ? "" : HYPERLINK_CLOSE}${hasAnsi ? RESET : ""}…`;
}

export function padVisible(value: string, width: number): string {
  return `${value}${" ".repeat(Math.max(0, width - visibleWidth(value)))}`;
}

export function wrapAnsi(value: string, maximumWidth: number): string[] {
  const width = Math.max(1, maximumWidth);
  const lines: string[] = [];

  for (const hardLine of value.split("\n")) {
    if (hardLine.length === 0) {
      lines.push("");
      continue;
    }

    let current = "";
    let currentWidth = 0;
    let activeAnsi = "";
    let activeHyperlink = "";
    const tokens = hardLine.match(TOKEN_PATTERN) ?? [];

    for (const token of tokens) {
      if (token.startsWith("\u001b[")) {
        current += token;
        if (token === RESET) {
          activeAnsi = "";
        } else {
          activeAnsi += token;
        }
        continue;
      }

      if (token.startsWith("\u001b]8;;")) {
        current += token;
        const hyperlinkMatch = HYPERLINK_PATTERN.exec(token);
        activeHyperlink = hyperlinkMatch?.[1] ? token : "";
        continue;
      }

      const tokenWidth = characterWidth(token);

      if (
        currentWidth + tokenWidth > width &&
        currentWidth > 0
      ) {
        lines.push(
          `${current.replace(/[ \t]+$/u, "")}${activeHyperlink === "" ? "" : HYPERLINK_CLOSE}${activeAnsi === "" ? "" : RESET}`,
        );
        current = `${activeHyperlink}${activeAnsi}${/^\s$/u.test(token) ? "" : token}`;
        currentWidth = /^\s$/u.test(token) ? 0 : tokenWidth;
        continue;
      }

      current += token;
      currentWidth += tokenWidth;
    }

    lines.push(current);
  }

  return lines;
}

export interface PanelOptions {
  readonly borderColor?: (value: string) => string;
  readonly titleColor?: (value: string) => string;
  readonly titleRight?: string;
  readonly width?: number;
}

export function panel(
  theme: AppTheme,
  title: string,
  rows: readonly string[],
  options: PanelOptions = {},
): string {
  const width = Math.max(20, options.width ?? terminalWidth());
  const border = options.borderColor ?? theme.muted;
  const titleColor = options.titleColor ?? theme.accent;
  const titleRight = options.titleRight ?? "";
  const rightWidth = visibleWidth(titleRight);
  const rightSegment = titleRight === "" ? "" : ` ${titleRight} `;
  const accessibleTitle = truncateVisible(
    title,
    Math.max(0, width - 8 - rightWidth),
  );
  const titleWidth = visibleWidth(accessibleTitle);
  const topFill = Math.max(
    0,
    width - titleWidth - visibleWidth(rightSegment) - 5,
  );
  const contentWidth = Math.max(1, width - 4);
  const top = [
    border("╭─ "),
    theme.bold(titleColor(accessibleTitle)),
    border(` ${"─".repeat(topFill)}`),
    rightSegment,
    border("╮"),
  ].join("");
  const bottom = border(`╰${"─".repeat(width - 2)}╯`);

  return [
    top,
    ...rows.map((row) => {
      const fitted = truncateVisible(row, contentWidth);
      return `${border("│")} ${fitted}${" ".repeat(Math.max(0, contentWidth - visibleWidth(fitted)))} ${border("│")}`;
    }),
    bottom,
  ].join("\n");
}
