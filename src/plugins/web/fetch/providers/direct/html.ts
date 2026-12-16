export interface ExtractedHtmlPage {
  readonly title: string;
  readonly content: string;
  readonly publishedAt: string | null;
}

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/giu, (match, code: string) => {
      const parsed = Number.parseInt(code, 16);
      return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : match;
    })
    .replace(/&#(\d+);/gu, (match, code: string) => {
      const parsed = Number.parseInt(code, 10);
      return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : match;
    })
    .replace(/&nbsp;/giu, " ")
    .replace(/&lt;/giu, "<")
    .replace(/&gt;/giu, ">")
    .replace(/&quot;/giu, '"')
    .replace(/&#39;|&apos;/giu, "'")
    .replace(/&amp;/giu, "&");
}

function inlineText(value: string): string {
  return decodeHtmlEntities(value.replace(/<[^>]*>/gu, " "))
    .replace(/\s+/gu, " ")
    .trim();
}

function parseAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern =
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gu;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(source)) !== null) {
    const name = match[1]?.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";

    if (name !== undefined) {
      attributes[name] = decodeHtmlEntities(value);
    }
  }

  return attributes;
}

function extractMeta(html: string): Record<string, string> {
  const meta: Record<string, string> = {};
  const pattern = /<meta\b([^>]*)>/giu;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(html)) !== null) {
    const attributes = parseAttributes(match[1] ?? "");
    const key = (
      attributes.property ??
      attributes.name ??
      attributes.itemprop ??
      ""
    )
      .trim()
      .toLowerCase();
    const content = attributes.content?.trim();

    if (key.length > 0 && content !== undefined && content.length > 0) {
      meta[key] = content;
    }
  }

  return meta;
}

const PUBLISHED_KEYS = [
  "article:published_time",
  "og:published_time",
  "datepublished",
  "publishdate",
  "pubdate",
  "date",
  "dc.date",
  "dcterms.created",
];

function extractPublishedAt(
  html: string,
  meta: Readonly<Record<string, string>>,
): string | null {
  for (const key of PUBLISHED_KEYS) {
    const value = meta[key]?.trim();

    if (value !== undefined && value.length > 0) {
      return value;
    }
  }

  const timeMatch = /<time\b[^>]*\bdatetime\s*=\s*["']([^"']+)["']/iu.exec(html);
  const datetime = timeMatch?.[1]?.trim();
  return datetime !== undefined && datetime.length > 0 ? datetime : null;
}

const UNWANTED_TAGS = [
  "script",
  "style",
  "noscript",
  "svg",
  "iframe",
  "template",
  "canvas",
  "nav",
  "footer",
  "aside",
  "form",
  "button",
  "select",
];

function removeUnwantedElements(html: string): string {
  let result = html.replace(/<!--[\s\S]*?-->/gu, " ");

  for (const tag of UNWANTED_TAGS) {
    const pattern = new RegExp(
      `<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`,
      "giu",
    );
    result = result.replace(pattern, " ");
  }

  return result;
}

function largestBlock(html: string, pattern: RegExp): string {
  let largest = "";

  for (const match of html.matchAll(pattern)) {
    const block = match[1] ?? "";
    if (block.length > largest.length) {
      largest = block;
    }
  }

  return largest;
}

function cleanHtmlToText(fragment: string): string {
  let result = removeUnwantedElements(fragment);

  result = result
    .replace(/<h([1-6])\b[^>]*>/giu, (_match, level: string) => {
      return `\n\n${"#".repeat(Number(level))} `;
    })
    .replace(/<\/h[1-6]\s*>/giu, "\n\n")
    .replace(/<li\b[^>]*>/giu, "\n- ")
    .replace(/<\/li\s*>/giu, "\n")
    .replace(/<br\s*\/?>/giu, "\n")
    .replace(
      /<\/?(?:p|div|section|article|main|tr|ul|ol|table|blockquote|pre|dt|dd|header)\b[^>]*>/giu,
      "\n",
    )
    .replace(/<[^>]*>/gu, "");

  const decoded = decodeHtmlEntities(result);
  const lines = decoded
    .replace(/\r\n?/gu, "\n")
    .split("\n")
    .map((line) => line.replace(/\u00a0/gu, " ").replace(/[ \t]+/gu, " ").trim());
  const output: string[] = [];

  for (const line of lines) {
    if (line.length === 0) {
      if (output.length === 0 || output[output.length - 1] === "") {
        continue;
      }
      output.push("");
      continue;
    }

    if (line.startsWith("#") && output.length > 0 && output[output.length - 1] !== "") {
      output.push("");
    }

    output.push(line);
  }

  return output.join("\n").trim();
}

export function extractHtmlPage(html: string): ExtractedHtmlPage {
  const meta = extractMeta(html);
  const rawTitle = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/iu.exec(html)?.[1];
  const title =
    inlineText(rawTitle ?? "") ||
    meta["og:title"]?.trim() ||
    meta["twitter:title"]?.trim() ||
    "";
  const publishedAt = extractPublishedAt(html, meta);

  const article = largestBlock(
    html,
    /<article\b[^>]*>([\s\S]*?)<\/article\s*>/giu,
  );
  const main = largestBlock(
    html,
    /<main\b[^>]*>([\s\S]*?)<\/main\s*>/giu,
  );
  const body = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/iu.exec(html)?.[1] ?? html;
  const content = [article, main, body]
    .map((candidate) => cleanHtmlToText(candidate))
    .find((candidate) => candidate.length > 0) ?? "";

  return { title, content, publishedAt };
}
