import type { AgentToolGuard } from "../core/tools/index.js";

export interface ResearchGuardOptions {
  readonly maxSearchCalls?: number;
  readonly maxBlockedCalls?: number;
  readonly maxConsecutiveNoProgress?: number;
  readonly similarityThreshold?: number;
  readonly maxCandidateUrls?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

function extractQuotedAnchors(question: string): string[] {
  return [...question.matchAll(/[“"「『']([^”"」』']{2,30})[”"」』']/gu)].flatMap(
    (match) => (match[1] === undefined ? [] : [match[1].trim()]),
  );
}

function extractAnchors(question: string): string[] {
  const quoted = extractQuotedAnchors(question);
  if (quoted.length > 0) {
    return [...new Set(quoted)];
  }

  const normalized = question
    .trim()
    .replace(/^(?:请问|问一下|我想知道|你知道)\s*/u, "");
  const chinese = /^(.{2,40}?)(?:在网络上|在网上|在互联网上|是什么|是谁|指谁|是什么意思|什么意思|什么梗|的梗|怎么火|为什么火)/u.exec(
    normalized,
  )?.[1]?.trim();
  const english = /^(?:who is|what is|what does)\s+(.{2,40}?)(?:\?|$)/iu.exec(
    normalized,
  )?.[1]?.trim();
  const anchor = chinese ?? english;

  return anchor === undefined || anchor.length === 0 ? [] : [anchor];
}

function characterBigrams(value: string): Set<string> {
  const characters = [...value];
  if (characters.length < 2) {
    return new Set(characters);
  }

  return new Set(
    characters.slice(0, -1).map(
      (character, index) => `${character}${characters[index + 1] ?? ""}`,
    ),
  );
}

function similarity(left: string, right: string): number {
  const leftBigrams = characterBigrams(normalize(left));
  const rightBigrams = characterBigrams(normalize(right));

  if (leftBigrams.size === 0 || rightBigrams.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const value of leftBigrams) {
    if (rightBigrams.has(value)) {
      intersection += 1;
    }
  }
  return intersection / (leftBigrams.size + rightBigrams.size - intersection);
}

function searchResultUrls(output: unknown): string[] {
  if (!isRecord(output) || !Array.isArray(output.results)) {
    return [];
  }

  return output.results.flatMap((item) => {
    if (!isRecord(item) || !isRecord(item.source)) {
      return [];
    }
    return typeof item.source.url === "string" ? [item.source.url] : [];
  });
}

export function createResearchGuard(
  originalQuestion: string,
  options: ResearchGuardOptions = {},
): AgentToolGuard {
  const anchors = extractAnchors(originalQuestion).map(normalize);
  const maxSearchCalls = options.maxSearchCalls ?? 8;
  const maxBlockedCalls = options.maxBlockedCalls ?? 4;
  const maxConsecutiveNoProgress =
    options.maxConsecutiveNoProgress ?? 2;
  const similarityThreshold = options.similarityThreshold ?? 0.9;
  const maxCandidateUrls = options.maxCandidateUrls ?? 80;
  const seenQueries: string[] = [];
  const seenUrls = new Set<string>();
  let executedSearchCalls = 0;
  let blockedCalls = 0;
  let consecutiveNoProgress = 0;

  return {
    beforeCall: (call) => {
      if (call.name !== "web-search") {
        return { allow: true };
      }

      if (executedSearchCalls >= maxSearchCalls) {
        return {
          allow: false,
          stop: true,
          errorType: "search_budget_exhausted",
          message: `本轮搜索已达到 ${maxSearchCalls} 次，停止继续检索。`,
        };
      }

      const query =
        typeof call.arguments.query === "string"
          ? call.arguments.query.trim()
          : "";
      const normalizedQuery = normalize(query);

      if (
        anchors.length > 0 &&
        !anchors.some((anchor) => normalizedQuery.includes(anchor))
      ) {
        blockedCalls += 1;
        return {
          allow: false,
          stop: blockedCalls >= maxBlockedCalls,
          errorType: "query_drift",
          message:
            `查询“${query}”偏离原始问题实体。` +
            `后续搜索应包含：${anchors.join("、")}。`,
        };
      }

      const duplicate = seenQueries.some(
        (previous) =>
          normalize(previous) === normalizedQuery ||
          similarity(previous, query) >= similarityThreshold,
      );
      if (duplicate) {
        blockedCalls += 1;
        return {
          allow: false,
          stop: blockedCalls >= maxBlockedCalls,
          errorType: "duplicate_query",
          message: `查询“${query}”与之前搜索过于相似，请改用新的关键词。`,
        };
      }

      seenQueries.push(query);
      executedSearchCalls += 1;
      return { allow: true };
    },
    afterCall: (call, output) => {
      if (call.name !== "web-search") {
        return {};
      }

      const newUrls = searchResultUrls(output).filter(
        (url) => !seenUrls.has(url),
      );
      if (newUrls.length === 0) {
        consecutiveNoProgress += 1;
      } else {
        consecutiveNoProgress = 0;
        newUrls.forEach((url) => seenUrls.add(url));
      }

      if (consecutiveNoProgress >= maxConsecutiveNoProgress) {
        return {
          stop: true,
          reason:
            "连续搜索没有发现新的结果 URL，停止重复检索并使用已有资料回答。",
        };
      }
      if (seenUrls.size >= maxCandidateUrls) {
        return {
          stop: true,
          reason: `本轮候选来源数量达到安全上限 ${maxCandidateUrls}，停止继续检索。`,
        };
      }
      return {};
    },
  };
}

export { extractAnchors };
