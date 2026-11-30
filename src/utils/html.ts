export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function decodeHtml(value: string): string {
  return value
    .replace(/&#(\d+);/gu, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&#x([0-9a-f]+);/giu, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&nbsp;", " ");
}

export function textContent(fragment: string): string {
  return decodeHtml(
    fragment.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ").trim(),
  );
}

export function getAttribute(tag: string, name: string): string | null {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const pattern = new RegExp(
    `(?:^|\\s)${escapedName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "iu",
  );
  const match = pattern.exec(tag);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null;
}

export function decodeHtmlUrl(value: string): string {
  return value.trim().replaceAll("&amp;", "&").replaceAll("&#38;", "&");
}

export function injectIntoHead(html: string, injection: string): string {
  if (/<head[^>]*>/iu.test(html)) {
    return html.replace(/<head([^>]*)>/iu, `<head$1>\n${injection}`);
  }

  return `${injection}\n${html}`;
}
