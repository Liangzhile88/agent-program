export type QuestionKind =
  | "direct"
  | "meme"
  | "fresh"
  | "research"
  | "resource";

export interface QuestionProfile {
  readonly kind: QuestionKind;
  readonly needsFreshSearch: boolean;
  readonly needsDeepResearch: boolean;
  readonly reasons: readonly string[];
}

const FRESH_PATTERNS: readonly RegExp[] = [
  /最新/u,
  /最近/u,
  /近期/u,
  /今天/u,
  /今日/u,
  /实时/u,
  /新闻/u,
  /热搜/u,
  /天气/u,
  /价格/u,
  /(?:现在|当前|目前).{0,16}(?:新闻|消息|动态|进展|版本|发布|价格|行情|天气|政策)/u,
  /(?:版本|发布|发生).{0,16}(?:更新|变化|时间|日期|公告|事件|版本)/u,
  /(?:网络上|网上).{0,30}(?:是谁|指谁|指什么|什么意思|人物)/u,
  /网红/u,
  /\blatest\b/iu,
  /\btoday\b/iu,
  /\bnews\b/iu,
  /\bcurrent\s+(?:version|release|status|price|news)\b/iu,
];

const MEME_PATTERNS: readonly RegExp[] = [
  /梗/u,
  /网络用语/u,
  /流行语/u,
  /怎么火/u,
  /为什么火/u,
  /是什么梗/u,
  /\bmeme\b/iu,
];

const RESOURCE_PATTERNS: readonly RegExp[] = [
  /链接(?!(?:器|错误|失败|问题|过程|时))/u,
  /下载/u,
  /官网/u,
  /网页版/u,
  /在线(?:观看|播放|运行|实验|仿真|体验|使用|查看|测试|玩)/u,
  /仿真/u,
  /演示(?:视频|动画|实验|页面|链接|地址|程序|工具)/u,
  /教程/u,
  /(?:资源|素材)(?:下载|分享|合集|链接|地址|库|网站)/u,
  /(?:图片|视频|音频|表情包)素材/u,
  /(?:求|找|要|发|分享).{0,4}(?:资源|素材|视频|图片|音频)/u,
  /安装包/u,
  /源码/u,
  /在哪(?:里|儿)?(?:能|可以)?(?:看|找|下载|买|获取)/u,
  /\b(?:link|download|official site|tutorial|demo|online)\b/iu,
];

const RESEARCH_PATTERNS: readonly RegExp[] = [
  /为什么/u,
  /原因/u,
  /影响/u,
  /比较/u,
  /区别/u,
  /分析/u,
  /梳理/u,
  /事件/u,
  /争议/u,
  /时间线/u,
  /证据/u,
  /可靠/u,
  /谁(?:提出|发明|创造|带火|捧红)/u,
  /(?:怎么|如何|为什么)(?:会)?(?:火|流行|走红|传开)/u,
  /\bcompare\b/iu,
  /\banaly[sz]e\b/iu,
  /\bwhy\b/iu,
  /\bevidence\b/iu,
  /\btimeline\b/iu,
];

const ORIGIN_PATTERNS: readonly RegExp[] = [
  /出处/u,
  /来源/u,
  /原视频/u,
  /原帖/u,
  /最早(?:版本|出处|发布|提出|出现)/u,
  /(?:哪儿|哪里|哪来)的(?:说法|梗|视频|创意)/u,
];

export function classifyQuestion(input: string): QuestionProfile {
  const normalized = input.trim();
  const freshReasons = FRESH_PATTERNS.filter((pattern) =>
    pattern.test(normalized),
  ).map((pattern) => pattern.source);
  const memeReasons = MEME_PATTERNS.filter((pattern) =>
    pattern.test(normalized),
  ).map((pattern) => pattern.source);
  const researchReasons = RESEARCH_PATTERNS.filter((pattern) =>
    pattern.test(normalized),
  ).map((pattern) => pattern.source);
  const resourceReasons = RESOURCE_PATTERNS.filter((pattern) =>
    pattern.test(normalized),
  ).map((pattern) => pattern.source);
  const originReasons = ORIGIN_PATTERNS.filter((pattern) =>
    pattern.test(normalized),
  ).map((pattern) => pattern.source);
  const needsFreshSearch =
    freshReasons.length > 0 || memeReasons.length > 0;
  const needsDeepResearch =
    researchReasons.length > 0 || originReasons.length > 0;

  let kind: QuestionKind;
  if (memeReasons.length > 0) {
    kind = "meme";
  } else if (researchReasons.length > 0) {
    kind = "research";
  } else if (resourceReasons.length > 0) {
    kind = "resource";
  } else if (originReasons.length > 0) {
    kind = "research";
  } else if (needsFreshSearch) {
    kind = "fresh";
  } else {
    kind = "direct";
  }

  return {
    kind,
    needsFreshSearch,
    needsDeepResearch,
    reasons: [
      ...memeReasons,
      ...resourceReasons,
      ...originReasons,
      ...freshReasons,
      ...researchReasons,
    ],
  };
}

export function buildQuestionStrategyPrompt(
  profile: QuestionProfile,
): string {
  if (profile.kind === "meme") {
    return `本题采用“网络梗核验”策略：
- 保持梗词原样，围绕它搜索当前含义、出处、流行时间和常见用法。
- 优先形成三类查询：“梗词 + 什么意思/含义”、“梗词 + 出处/来源/原视频”、“梗词 + 最近流行/怎么火/平台”。每类可以换用不同关键词或平台再搜一次。
- 若梗词有别名、缩写、英文名或常见错写，可以保留原梗词后追加别名再搜；不要切换到同名但无关的实体。
- 不要因为同名人物、相似英文词或搜索结果噪声切换到无关实体。
- 优先交叉核验至少两个独立来源；摘要不足时抓取最相关的一个或两个页面。
- 回答先给当前最常见含义，再说明出处、传播阶段、使用语境和其他可能解释。
- 无法确认出处时明确说“未能确认”，不要把推测写成来源事实。`;
  }

  if (profile.kind === "resource") {
    return `本题采用“资源定位”策略：
- 先调用 web-search 查找可访问的资源页，必要时调用 web-fetch 核验页面是否有效。
- 优先官方、原始发布页或可信平台；区分原始资源、转载和合集。
- 围绕“资源名 + 类型（视频/教程/下载/官网）”“资源名 + 平台”“资源名 + 在线/网页版”扩展查询，每次保留原始资源名。
- 回答直接给出可访问链接，并标注来源和时间；无法确认有效链接时明确说明，不要编造 URL。`;
  }

  if (profile.kind === "fresh") {
    return `本题采用“时效信息”策略：
- 先调用 web-search 查找近期资料，必要时调用 web-fetch 核验正文。
- 对网络梗、流行语和事件优先保留时间与来源，不把旧含义当成当前唯一含义。
- 不要求用户补充时间范围；采用当前时间下最合理的解释。`;
  }

  if (profile.kind === "research") {
    return `本题采用“研究分析”策略：
- 需要搜索或抓取时至少核验多个独立来源。
- 区分已确认事实、相关性、因果假设和未知信息。
- 不向用户反问；信息不足时给出当前最佳解释并标明假设。`;
  }

  return `本题采用“直接回答”策略：
- 稳定知识直接回答，避免不必要的联网调用。
- 如果问题涉及易变化或没有把握的事实，再调用可用搜索工具核验。
- 不要要求用户补充信息后再回答；直接给出当前最佳答案和必要假设。`;
}
