import type { LlmMessage } from "../core/llm/types.js";

export interface FinalizationEvidenceOptions {
  readonly maxSources?: number;
  readonly maxChars?: number;
}

interface EvidenceSource {
  readonly order: number;
  readonly url: string;
  readonly title: string;
  readonly snippet: string;
  readonly content: string | null;
  readonly publishedAt: string | null;
  readonly offset: number | null;
}

const DEFAULT_MAX_SOURCES = 20;
const DEFAULT_MAX_CHARS = 28_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseRecord(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.href;
  } catch {
    return url.trim();
  }
}

function truncateText(value: string, maximum: number): string {
  const characters = [...value];
  return characters.length <= maximum
    ? value
    : `${characters.slice(0, Math.max(1, maximum - 1)).join("")}…`;
}

function currentTurn(messages: readonly LlmMessage[]): readonly LlmMessage[] {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === "user") {
      return messages.slice(index + 1);
    }
  }

  return messages;
}

function searchSources(
  payload: Record<string, unknown>,
  orderStart: number,
): EvidenceSource[] {
  const results = Array.isArray(payload.results) ? payload.results : [];

  return results.flatMap((item, index) => {
    if (!isRecord(item)) {
      return [];
    }

    const source = isRecord(item.source) ? item.source : {};
    const url = stringValue(item.url) || stringValue(source.url);

    if (url.length === 0) {
      return [];
    }

    return [
      {
        order: orderStart + index,
        url,
        title: stringValue(item.title) || stringValue(source.title),
        snippet:
          stringValue(item.snippet) ||
          stringValue(item.summary) ||
          stringValue(source.text),
        content: null,
        publishedAt:
          stringValue(item.publishedAt) ||
          stringValue(source.publishedAt) ||
          null,
        offset: null,
      },
    ];
  });
}

function fetchSource(
  payload: Record<string, unknown>,
  order: number,
): EvidenceSource | null {
  if (payload.ok !== true) {
    return null;
  }

  const source = isRecord(payload.source) ? payload.source : {};
  const url = stringValue(payload.url) || stringValue(source.url);
  const content = stringValue(payload.content);
  const offset =
    typeof payload.offset === "number" &&
    Number.isInteger(payload.offset) &&
    payload.offset >= 0
      ? payload.offset
      : null;

  if (url.length === 0 || content.length === 0) {
    return null;
  }

  return {
    order,
    url,
    title: stringValue(payload.title) || stringValue(source.title),
    snippet: "",
    content,
    publishedAt:
      stringValue(payload.publishedAt) ||
      stringValue(source.publishedAt) ||
      null,
    offset,
  };
}

function mergeSource(
  sources: Map<string, EvidenceSource>,
  source: EvidenceSource,
): void {
  const baseUrl = normalizeUrl(source.url);
  const key =
    source.offset !== null && source.offset > 0
      ? `${baseUrl}#offset=${source.offset}`
      : baseUrl;

  if (key.length === 0) {
    return;
  }

  const existing = sources.get(key);

  if (existing === undefined) {
    sources.set(key, source);
    return;
  }

  sources.set(key, {
    order: Math.min(existing.order, source.order),
    url: existing.url,
    title: existing.title || source.title,
    snippet: existing.snippet || source.snippet,
    content:
      existing.content === null
        ? source.content
        : source.content === null
          ? existing.content
          : source.content.length > existing.content.length
            ? source.content
            : existing.content,
    publishedAt: existing.publishedAt ?? source.publishedAt,
    offset: existing.offset ?? source.offset,
  });
}

function formatSource(source: EvidenceSource, index: number): string {
  const offsetLabel =
    source.offset !== null && source.offset > 0
      ? `（正文片段，起始字符 ${source.offset}）`
      : "";
  const lines = [
    `[来源 ${index + 1}] ${source.title || "(无标题)"}${offsetLabel}`,
    `URL: ${source.url}`,
  ];

  if (source.publishedAt !== null) {
    lines.push(`发布时间: ${source.publishedAt}`);
  }

  if (source.content !== null) {
    lines.push(`正文摘录：\n${source.content}`);
  } else {
    lines.push(`搜索摘要：${source.snippet || "（无摘要）"}`);
  }

  return lines.join("\n");
}

export function selectFinalizationEvidence(
  messages: readonly LlmMessage[],
  options: FinalizationEvidenceOptions = {},
): string | undefined {
  const maxSources = Math.max(
    1,
    Math.floor(options.maxSources ?? DEFAULT_MAX_SOURCES),
  );
  const maxChars = Math.max(500, Math.floor(options.maxChars ?? DEFAULT_MAX_CHARS));
  const sources = new Map<string, EvidenceSource>();
  const turn = currentTurn(messages);

  for (let index = 0; index < turn.length; index += 1) {
    const message = turn[index];

    if (message?.role !== "tool") {
      continue;
    }

    const payload = parseRecord(message.content);

    if (payload === null) {
      continue;
    }

    const isSearch =
      message.name === "web-search" ||
      (message.name === undefined && Array.isArray(payload.results));
    const isFetch =
      message.name === "web-fetch" ||
      (message.name === undefined &&
        payload.ok === true &&
        typeof payload.content === "string");

    if (isSearch) {
      for (const source of searchSources(payload, index * 1_000)) {
        mergeSource(sources, source);
      }
      continue;
    }

    if (isFetch) {
      const source = fetchSource(payload, index);
      if (source !== null) {
        mergeSource(sources, source);
      }
    }
  }

  if (sources.size === 0) {
    return undefined;
  }

  const ordered = [...sources.values()];
  const fetched = ordered.filter((source) => source.content !== null);
  const snippets = ordered.filter((source) => source.content === null);
  const selected = [...fetched, ...snippets].slice(0, maxSources);
  const perSourceChars = Math.max(
    300,
    Math.floor(maxChars / Math.max(1, selected.length)) - 200,
  );
  const sections: string[] = [];
  let used = 0;

  for (const source of selected) {
    const body = truncateText(
      source.content ?? source.snippet,
      perSourceChars,
    );
    const block = formatSource(
      { ...source, content: source.content === null ? null : body, snippet: body },
      sections.length,
    );

    if (used + block.length > maxChars) {
      const remaining = maxChars - used;

      if (remaining < 200) {
        break;
      }

      sections.push(truncateText(block, remaining));
      break;
    }

    sections.push(block);
    used += block.length + 2;
  }

  if (sections.length === 0) {
    return undefined;
  }

  const omitted = ordered.length - selected.length;
  return [
    `本轮候选来源共 ${ordered.length} 个；以下优先列出已抓取正文的来源，共 ${sections.length} 个。`,
    ...(omitted > 0
      ? [`其余 ${omitted} 个候选来源未放入本次上下文。`]
      : []),
    "",
    sections.join("\n\n"),
  ].join("\n");
}