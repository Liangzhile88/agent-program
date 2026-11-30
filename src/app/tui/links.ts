const OSC8_START = "\u001b]8;;";
const OSC8_END = "\u001b]8;;\u001b\\";
const ST = "\u001b\\";

export function sanitizeHyperlinkTarget(value: string): string | null {
  const target = value.replace(/[\u0000-\u001f\u007f]/gu, "").trim();

  try {
    const url = new URL(target);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function hyperlink(
  target: string,
  label: string,
  style: (value: string) => string = (value) => value,
): string {
  const safeTarget = sanitizeHyperlinkTarget(target);

  if (safeTarget === null) {
    return style(label);
  }

  return `${OSC8_START}${safeTarget}${ST}${style(label)}${OSC8_END}`;
}

export function extractHttpLinks(value: string): string[] {
  const matches = [
    ...value.matchAll(/\[[^\]\n]+\]\(([^) \n]+)\)/gu),
    ...value.matchAll(/(?<!\]\()https?:\/\/[^\s<>|]+/gu),
  ]
    .map((match) => match[1] ?? match[0])
    .map((target) => target.replace(/[),.;!?，。；！？]+$/u, ""))
    .map(sanitizeHyperlinkTarget)
    .filter((target): target is string => target !== null);

  return [...new Set(matches)];
}
