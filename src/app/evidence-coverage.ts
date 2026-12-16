import {
  extractCutoffDate,
  extractEvidenceDateClues,
  isCountQuestion,
  isOriginQuestion,
} from "../core/runtime/index.js";

export type EvidenceCoverageDimension =
  | "entity"
  | "attribute"
  | "time"
  | "source";

export interface EvidenceCoveragePlan {
  readonly anchors: readonly string[];
  readonly focusTerms: readonly string[];
  readonly cutoffDate: string | null;
  readonly requiresDate: boolean;
  readonly requiresEntity: boolean;
  readonly requiresAttribute: boolean;
  readonly requiresCrossCheck: boolean;
  readonly countQuestion: boolean;
  readonly resourceLookup: boolean;
  readonly dimensions: readonly EvidenceCoverageDimension[];
}

export interface EvidenceCoverageStatus {
  readonly complete: boolean;
  readonly covered: readonly EvidenceCoverageDimension[];
  readonly missing: readonly EvidenceCoverageDimension[];
}

export interface EvidenceCoverageDecision {
  readonly reason: string;
}

export interface EvidenceCoverage {
  readonly plan: EvidenceCoveragePlan;
  observe(callName: string, output: unknown): EvidenceCoverageDecision | null;
  status(): EvidenceCoverageStatus;
}

const DIMENSION_LABELS: Readonly<
  Record<EvidenceCoverageDimension, string>
> = {
  entity: "实体/对象",
  attribute: "目标属性",
  time: "时间/截止日期",
  source: "来源交叉验证",
};

const DATE_QUESTION_PATTERN =
  /什么时候|何时|哪一年|哪年|几月|几号|哪一天|哪日|日期|发布时间|发布日期|时间点|时间/u;

const RESOURCE_LOOKUP_PATTERN =
  /链接|下载|在线|网页版|官网|教程|素材|表情包|合集|在哪里看|哪里看|在哪看|资源/u;

const CUTOFF_EXPRESSION_PATTERN =
  /(?:截止到|截至|截止至|截止(?:日期|时间)?(?:为|是)?)\s*[:：]?\s*(?:\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*[日号]?|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})/gu;

const QUESTION_STOP_PHRASES: readonly string[] = [
  "在互联网上",
  "指的是什么",
  "指的是谁",
  "是什么意思",
  "什么时候",
  "为什么火",
  "怎么火",
  "是什么梗",
  "什么梗",
  "我想知道",
  "告诉我",
  "你知道",
  "问一下",
  "在网络上",
  "在网上",
  "什么时候",
  "哪一天",
  "哪一年",
  "有多少",
  "多少个",
  "多少位",
  "多少次",
  "多少个",
  "为什么会",
  "是什么",
  "是谁",
  "指谁",
  "指什么",
  "怎么样",
  "为什么",
  "如何",
  "怎么",
  "何时",
  "哪年",
  "几月",
  "几号",
  "哪个",
  "哪些",
  "哪里",
  "哪儿",
  "哪所",
  "多少",
  "几个",
  "几项",
  "几次",
  "几位",
  "几种",
  "几家",
  "共计",
  "总共",
  "一共",
  "合计",
  "总数",
  "数量",
  "共有",
  "是否",
  "是不是",
  "能否",
  "可以吗",
  "问题",
  "请问",
  "这个",
  "那个",
  "这些",
  "那些",
  "一个",
  "一种",
];

const EDGE_PARTICLES_PREFIX = /^(?:的|了|吗|呢|在|是|为|有|和|与|及|或|这|那|此|其)+/u;
const EDGE_PARTICLES_SUFFIX = /(?:的|了|吗|呢|在|是|为|有|和|与|及|或)+$/u;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

function trimEdgeParticles(value: string): string {
  let result = value;
  let previous = "";
  while (result !== previous) {
    previous = result;
    result = result
      .replace(EDGE_PARTICLES_PREFIX, "")
      .replace(EDGE_PARTICLES_SUFFIX, "");
  }
  return result;
}

function extractFocusTerms(
  question: string,
  anchors: readonly string[],
): string[] {
  let text = question.trim();
  for (const anchor of anchors) {
    if (anchor.trim().length > 0) {
      text = text.split(anchor).join(" ");
    }
  }
  text = text.replace(CUTOFF_EXPRESSION_PATTERN, " ");

  const phrases = [...QUESTION_STOP_PHRASES].sort(
    (left, right) => right.length - left.length,
  );
  for (const phrase of phrases) {
    text = text.split(phrase).join(" ");
  }

  const terms = text
    .split(/[\s\p{P}\p{S}]+/u)
    .map(trimEdgeParticles)
    .filter((term) => term.length >= 2 && term.length <= 20);

  return [...new Set(terms)];
}

export function extractEvidenceCoveragePlan(
  question: string,
  options: { readonly anchors?: readonly string[] } = {},
): EvidenceCoveragePlan {
  const anchors = [
    ...new Set(
      (options.anchors ?? [])
        .map((anchor) => anchor.trim())
        .filter((anchor) => anchor.length > 0),
    ),
  ];
  const focusTerms = extractFocusTerms(question, anchors);
  const cutoffDate = extractCutoffDate(question);
  const requiresDate =
    cutoffDate !== null || DATE_QUESTION_PATTERN.test(question);
  const countQuestion = isCountQuestion(question);
  const resourceLookup = RESOURCE_LOOKUP_PATTERN.test(question);
  const requiresEntity = anchors.length > 0;
  const requiresAttribute = focusTerms.length > 0 || countQuestion;
  const requiresCrossCheck =
    isOriginQuestion(question) ||
    /为什么|原因|影响|比较|区别|分析|梳理|争议|时间线|证据|可靠|最早|首次/u.test(
      question,
    );

  const dimensions: EvidenceCoverageDimension[] = [];
  if (requiresEntity) {
    dimensions.push("entity");
  }
  if (requiresAttribute) {
    dimensions.push("attribute");
  }
  if (requiresDate) {
    dimensions.push("time");
  }
  if (
    requiresEntity ||
    requiresAttribute ||
    requiresDate ||
    countQuestion ||
    cutoffDate !== null
  ) {
    dimensions.push("source");
  }

  return {
    anchors,
    focusTerms,
    cutoffDate,
    requiresDate,
    requiresEntity,
    requiresAttribute,
    requiresCrossCheck,
    countQuestion,
    resourceLookup,
    dimensions,
  };
}

interface EvidenceObservation {
  readonly kind: "search" | "fetch";
  readonly sourceKey: string;
  readonly text: string;
  readonly publishedAt: string;
}

function stringField(
  record: Record<string, unknown>,
  key: string,
): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function sourceKeyFor(
  url: string,
  fallback: string,
): string {
  if (url.trim().length > 0) {
    try {
      const hostname = new URL(url)
        .hostname.toLowerCase()
        .replace(/^www\./u, "");
      if (hostname.length > 0) {
        return `host:${hostname}`;
      }
    } catch {
      return `url:${url.trim().toLowerCase()}`;
    }
  }
  return fallback;
}

function collectObservations(
  callName: string,
  output: unknown,
): EvidenceObservation[] {
  if (!isRecord(output)) {
    return [];
  }

  if (callName === "web-search") {
    const results = Array.isArray(output.results) ? output.results : [];
    const observations: EvidenceObservation[] = [];
    results.forEach((item, index) => {
      if (!isRecord(item)) {
        return;
      }
      const source = isRecord(item.source) ? item.source : {};
      const title = stringField(source, "title") || stringField(item, "title");
      const snippet =
        stringField(item, "snippet") ||
        stringField(item, "summary") ||
        stringField(item, "description");
      const extra = stringField(source, "text");
      const text = [title, snippet, extra]
        .filter((part) => part.length > 0)
        .join("\n");
      if (normalize(text).length < 2) {
        return;
      }
      const url = stringField(source, "url") || stringField(item, "url");
      const publishedAt =
        stringField(item, "publishedAt") ||
        stringField(source, "publishedAt");
      observations.push({
        kind: "search",
        sourceKey: sourceKeyFor(
          url,
          `search:${index}:${normalize(title).slice(0, 40)}`,
        ),
        text,
        publishedAt,
      });
    });
    return observations;
  }

  if (callName === "web-fetch") {
    if (output.ok === false) {
      return [];
    }
    const source = isRecord(output.source) ? output.source : {};
    const title =
      stringField(output, "title") || stringField(source, "title");
    const content =
      stringField(output, "content") ||
      stringField(output, "text") ||
      stringField(source, "text");
    if (normalize(content).length < 4) {
      return [];
    }
    const url = stringField(output, "url") || stringField(source, "url");
    const publishedAt =
      stringField(output, "publishedAt") ||
      stringField(source, "publishedAt");
    return [
      {
        kind: "fetch",
        sourceKey: sourceKeyFor(url, `fetch:${normalize(title).slice(0, 40)}`),
        text: [title, content].filter((part) => part.length > 0).join("\n"),
        publishedAt,
      },
    ];
  }

  return [];
}

function containsCutoffDate(
  observation: EvidenceObservation,
  cutoffDate: string,
): boolean {
  if (
    observation.publishedAt.length > 0 &&
    extractEvidenceDateClues(observation.publishedAt, 2).some(
      (clue) => clue.date === cutoffDate,
    )
  ) {
    return true;
  }
  return extractEvidenceDateClues(
    `${observation.text}\n${observation.publishedAt}`,
    16,
  ).some((clue) => clue.date === cutoffDate);
}

function observationHasDate(
  observation: EvidenceObservation,
  cutoffDate: string | null,
): boolean {
  if (cutoffDate !== null) {
    return containsCutoffDate(observation, cutoffDate);
  }
  return (
    extractEvidenceDateClues(
      `${observation.text}\n${observation.publishedAt}`,
      8,
    ).length > 0
  );
}

export function createEvidenceCoverage(
  originalQuestion: string,
  options: { readonly anchors?: readonly string[] } = {},
): EvidenceCoverage {
  const plan = extractEvidenceCoveragePlan(originalQuestion, options);
  const trackable =
    plan.dimensions.includes("source") && !plan.resourceLookup;
  const rawAnchors = options.anchors ?? [];
  const normalizedAnchors = rawAnchors
    .map(normalize)
    .filter((anchor) => anchor.length > 0);
  const normalizedFocusTerms = plan.focusTerms
    .map(normalize)
    .filter((term) => term.length > 0);
  const coreSources = new Set<string>();
  let hasFetchCore = false;
  const coveredDimensions = new Set<EvidenceCoverageDimension>();

  const status = (): EvidenceCoverageStatus => {
    const enoughSources = plan.requiresCrossCheck
      ? coreSources.size >= 2
      : hasFetchCore || coreSources.size >= 2;
    const sourceCovered =
      enoughSources && (!plan.countQuestion || hasFetchCore);
    const covered = plan.dimensions.filter((dimension) => {
      if (dimension === "source") {
        return sourceCovered;
      }
      return coveredDimensions.has(dimension);
    });
    const missing = plan.dimensions.filter(
      (dimension) => !covered.includes(dimension),
    );
    const complete =
      trackable &&
      plan.dimensions.length > 0 &&
      missing.length === 0 &&
      sourceCovered;
    return { complete, covered, missing };
  };

  return {
    plan,
    observe: (callName, output) => {
      if (!trackable) {
        return null;
      }
      if (callName !== "web-search" && callName !== "web-fetch") {
        return null;
      }

      for (const observation of collectObservations(callName, output)) {
        const normalizedText = normalize(observation.text);
        const entityMatched =
          !plan.requiresEntity ||
          normalizedAnchors.some((anchor) =>
            normalizedText.includes(anchor),
          );
        const attributeMatched = plan.requiresAttribute
          ? plan.countQuestion
            ? /[0-9]/u.test(observation.text) &&
              (normalizedFocusTerms.length === 0 ||
                normalizedFocusTerms.some((term) =>
                  normalizedText.includes(term),
                ))
            : normalizedFocusTerms.some((term) =>
                normalizedText.includes(term),
              )
          : true;
        const timeMatched =
          !plan.requiresDate || observationHasDate(observation, plan.cutoffDate);

        if (entityMatched) {
          coveredDimensions.add("entity");
        }
        if (attributeMatched) {
          coveredDimensions.add("attribute");
        }
        if (timeMatched) {
          coveredDimensions.add("time");
        }

        const coreSatisfied =
          entityMatched && attributeMatched && timeMatched;
        if (coreSatisfied) {
          coreSources.add(observation.sourceKey);
          if (observation.kind === "fetch") {
            hasFetchCore = true;
          }
        }
      }

      const current = status();
      if (!current.complete) {
        return null;
      }
      const labels = current.covered.map(
        (dimension) => DIMENSION_LABELS[dimension],
      );
      return {
        reason: `证据已覆盖题目关键维度（${labels.join("、")}），停止继续检索并整理最终答案。`,
      };
    },
    status,
  };
}

export function buildEvidenceCoverageStrategyPrompt(
  question: string,
  options: { readonly anchors?: readonly string[] } = {},
): string {
  const plan = extractEvidenceCoveragePlan(question, options);
  if (
    plan.dimensions.length === 0 ||
    plan.countQuestion ||
    plan.resourceLookup ||
    isOriginQuestion(question)
  ) {
    return "";
  }
  const labels = plan.dimensions.map(
    (dimension) => DIMENSION_LABELS[dimension],
  );
  return `本题检索采用“证据覆盖度”停止条件（关键维度：${labels.join("、")}）：
- 每轮检索后检查关键维度是否已覆盖：实体/对象是否对应、目标属性是否出现、时间或截止日期是否对齐、来源是否足够可靠或已交叉核验。
- 已覆盖的维度不要重复搜索；仍缺失的维度要换关键词、换查询角度或换来源补充，不要只做同义改写。
- 关键维度覆盖充分后停止检索并整理答案，不要为凑搜索次数继续调用；公开来源确实无法补齐某维度时说明限制后作答。`;
}
