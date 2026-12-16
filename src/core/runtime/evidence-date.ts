export interface EvidenceDateClue {
  readonly date: string;
  readonly context: string;
}

const DATE_PATTERN =
  /(?<!\d)(\d{4})\s*(?:年|[-/.])\s*(\d{1,2})\s*(?:月|[-/.])\s*(\d{1,2})\s*[日号]?(?!\d)/gu;

const DATE_SCORE_PATTERN =
  /(?:截至|截止|数据|统计|更新|发布|快照|存档|归档|历史|版本|页面|日期|时间|count|total|updated|as[\s_-]*of|date|time)/iu;

const CONTEXT_BEFORE = 60;
const CONTEXT_AFTER = 100;
const MAX_CONTEXT_CHARS = 180;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function validDate(yearText: string, monthText: string, dayText: string): string | null {
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1000 ||
    year > 2999 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function normalizeEvidenceDate(value: string): string | null {
  const pattern = new RegExp(DATE_PATTERN.source, DATE_PATTERN.flags);
  const match = pattern.exec(value);
  if (
    match?.[1] === undefined ||
    match[2] === undefined ||
    match[3] === undefined
  ) {
    return null;
  }
  return validDate(match[1], match[2], match[3]);
}

function scoreContext(context: string, raw: string): number {
  let score = DATE_SCORE_PATTERN.test(context) ? 2 : 0;
  const withoutRaw = context.replace(raw, " ");
  if (/\d{2,}/u.test(withoutRaw)) {
    score += 2;
  }
  if (/(?:当前|实时|最新|current|live)/iu.test(context)) {
    score += 1;
  }
  return score;
}

function clipContext(value: string): string {
  const normalized = value.replace(/\s+/gu, " ").trim();
  const characters = [...normalized];
  return characters.length <= MAX_CONTEXT_CHARS
    ? normalized
    : `${characters.slice(0, MAX_CONTEXT_CHARS - 1).join("")}…`;
}

export function extractEvidenceDateClues(
  text: string,
  maxClues = 8,
): EvidenceDateClue[] {
  if (text.length === 0 || maxClues < 1) {
    return [];
  }

  const pattern = new RegExp(DATE_PATTERN.source, DATE_PATTERN.flags);
  const candidates: {
    readonly date: string;
    readonly context: string;
    readonly index: number;
    readonly score: number;
  }[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (
      match[1] === undefined ||
      match[2] === undefined ||
      match[3] === undefined
    ) {
      continue;
    }
    const date = validDate(match[1], match[2], match[3]);
    if (date === null) {
      continue;
    }
    const raw = match[0];
    const index = match.index;
    const context = clipContext(
      text.slice(
        Math.max(0, index - CONTEXT_BEFORE),
        Math.min(text.length, index + raw.length + CONTEXT_AFTER),
      ),
    );
    const key = `${date}\n${context}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    candidates.push({
      date,
      context,
      index,
      score: scoreContext(context, raw),
    });
  }

  return candidates
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, Math.max(1, Math.floor(maxClues)))
    .sort((left, right) => left.index - right.index)
    .map(({ date, context }) => ({ date, context }));
}

export function mergeEvidenceDateClues(
  ...groups: readonly (readonly EvidenceDateClue[])[]
): EvidenceDateClue[] {
  const merged: EvidenceDateClue[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    for (const clue of group) {
      const date = normalizeEvidenceDate(clue.date);
      if (date === null) {
        continue;
      }
      const context = clipContext(clue.context);
      const key = `${date}\n${context}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      merged.push({ date, context });
    }
  }
  return merged;
}
