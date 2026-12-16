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
- 检索结果已出现具体人物、机构、学历、日期或数字时，直接采用这些具体值；不要因为存在其他说法或信息不完整而省略已出现的关键字段。
- 不向用户反问；信息不足时给出当前最佳解释并标明假设。`;
  }

  return `本题采用“直接回答”策略：
- 稳定知识直接回答，避免不必要的联网调用。
- 如果问题涉及易变化或没有把握的事实，再调用可用搜索工具核验。
- 不要要求用户补充信息后再回答；直接给出当前最佳答案和必要假设。`;
}

const ATTACHMENT_PATTERN =
  /(?:!\[[^\]]*\]\(https?:\/\/[^)\s]+\)|\[(?:附件|attachment)[^\]]*\]\(https?:\/\/[^)\s]+\))/iu;
const ATTACHMENT_IMAGE_PATTERN =
  /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/gu;
const COUNT_PATTERN =
  /(?:共计|总共|一共|合计|总数|数量|多少(?:个|项|次|人|篇|条|位|种|家|部|页|张|台|件|所|门|集|期|届)|几(?:个|项|次|人|篇|条|位|种|家|部|页|张|台|件|所|门|集|期|届)|\bhow\s+many\b)/iu;
const CUTOFF_DATE_PATTERNS: readonly RegExp[] = [
  /(?:截止到|截至|截止至|截止(?:日期|时间)?(?:为|是)?)\s*[:：]?\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?/u,
  /(?:截止到|截至|截止至|截止(?:日期|时间)?(?:为|是)?)\s*[:：]?\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/u,
];
const ORIGIN_ATTRIBUTION_PATTERN =
  /(?:最早(?:版本|出处|发布|提出|出现)|出处|原视频|原帖|提出者|发明者|创作者|(?:哪儿|哪里|哪来)的(?:说法|梗|视频|创意)|谁(?:提出|发明|创造)|来源(?:是什么|在哪|哪里))/u;

export function isCountQuestion(input: string): boolean {
  return COUNT_PATTERN.test(input);
}

export function extractCutoffDate(input: string): string | null {
  for (const pattern of CUTOFF_DATE_PATTERNS) {
    const match = pattern.exec(input);
    if (match === null) {
      continue;
    }
    const year = match[1];
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (
      year === undefined ||
      !Number.isInteger(month) ||
      !Number.isInteger(day) ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31
    ) {
      continue;
    }
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return null;
}

export function isOriginQuestion(input: string): boolean {
  return ORIGIN_ATTRIBUTION_PATTERN.test(input);
}

export function buildCutoffDateStrategyPrompt(input: string): string {
  const cutoffDate = extractCutoffDate(input);
  if (cutoffDate === null) return "";
  return `本题带明确截止日期（${cutoffDate}）：
- 先把截止日期与运行时当前日期比较，明确它是过去、今天还是未来；过去时点的题目不能用运行时的实时当前值直接当作截止日值。
- 首轮查询就加入该截止日期；随后按“实体或稳定标识 + 截止日期”“实体或稳定标识 + 快照/存档/页面历史/历史版本/缓存”等不同维度扩展查询，每次保留题目实体或已发现的稳定标识，不要只换同义词。查询用空格分隔关键词，不要用英文双引号包裹整段查询。
- 搜索工具支持日期过滤时，可把 filters.publishedBefore 设为截止日期作为辅助筛选，但仍要核对页面内容或数据字段的时间，不能只凭页面发布时间判断数值时点。
- 从搜索结果、网页正文和 API/结构化返回中提取并保留证据的发布日期或数据日期（如 publishedAt、updated_at、as_of、日期字段或正文中的日期），把“证据日期”和“抓取时间/运行时当前时间”分开记录。
- 优先采用证据日期等于截止日期，或来源时间最接近截止日期的历史页面、快照、存档、历史版本；多个候选值冲突时按证据日期与截止日期的匹配程度取舍并说明口径。
- 实时接口、实时页面或结构化接口返回的值是运行时当前值，可能已经变化；只有实时当前值、没有截止日证据时，必须明确标注为“当前值”，不得写成截止日的精确值或历史值；无法与截止日期对齐时说明证据时间限制。`;
}

export function buildCountStrategyPrompt(input: string): string {
  if (!isCountQuestion(input)) return "";
  const cutoffDate = extractCutoffDate(input);
  const cutoffStrategy = buildCutoffDateStrategyPrompt(input);
  return `本题是数量统计题：
- 先区分“总量字段”和“限定口径字段”：带栏目、分类、时间范围、精选等限定语的数字只是子集，不是总数；题目问“共计/总共/一共/总数”时，必须找不带限定语的累计总量字段。
- 搜索结果出现详情页、个人页或条目页 URL 时，先从 URL 提取稳定标识（handle、用户 ID、条目 ID 等），再用“稳定标识 + 目标总量字段”重新搜索；只搜显示名容易命中同名实体或限定口径子集。
- 详情页返回验证码、登录限制、访问受限或反爬提示等阻止页时，不要反复抓同一页面或继续猜数字；改用同站公开的结构化端点、API 或数据接口，也可以读取该站公开的主页/内容列表页/分页子页、搜索摘要或缓存快照中显示的可见计数。可从已发现 URL、页面中的接口线索或通用结构化数据入口寻找，只读取与问题字段对应的键值，不依赖针对特定网站的记忆路径。
- 公开 API/JSON 或结构化数据中的目标字段是首选证据；无明确截止日期时拿到后即可采用并整理答案。
- 查询里不要写猜测的目标数字；按“显示名 → 稳定标识 → 结构化端点 → 截止日期 → 存档/快照”逐个维度换查询，不要只换同义词。查询用空格分隔关键词，不要用英文双引号包裹整段查询。
- 只读取搜索结果、页面或页面中明确给出的公开地址；不要靠反复增删 URL 查询参数、添加随机参数或猜测接口路径来试探数字。
- 找到目标字段后，最终答案必须给出一个明确数字，不要把“无法核验”当作结论；只有所有搜索和结构化端点都没有拿到总量时，才说明无法确认。
- 页面同时出现多个数字时，在答案中注明采用的字段和口径；仍无法确认总量时明确说明，不要拿子集数字充当答案。${cutoffDate === null || cutoffStrategy.length === 0 ? "" : `

${cutoffStrategy}
- 针对数量题：抓取到实时结构化字段后，继续核验该实体公开主页/内容列表页/分页子页或缓存快照中显示的累计字段；只读取搜索结果或页面已明确给出的公开地址，不要通过反复增删查询参数或猜测接口路径试探数字；页面被验证码或反爬拦截时，改用公开列表子页、搜索摘要或缓存入口，不要反复抓同一反爬页。
- 历史页面/缓存快照值与实时接口当前值不一致时，优先采用较早/来源时间最接近截止日的页面快照计数，并括注接口当前值；同一总量字段出现多个都未标日期的候选值时，对“共计/累计”口径优先采用较小的较早累计值（累计总量通常随时间递增），并括注较新的当前值；答案中简要说明采用口径。`}`;
}

export function buildOriginStrategyPrompt(input: string): string {
  if (!ORIGIN_ATTRIBUTION_PATTERN.test(input)) return "";
  return `本题是“最早提出者/出处”核验题：
- 先锁定题干所指的完整表述（有引号以引号内文字为准），把它作为一个整体核验；不要把其中某个子概念的提出者直接当作整句观点的最早提出者，除非该子说法就是日期最早的起点。
- 用空格分隔关键词搜索，不要用英文双引号包裹整段查询。先做 2 次搜索：完整表述 + 最早/提出者/出处；完整表述 + 原视频/发布时间。搜索后先扫标题和摘要，优先关注同时包含题干关键词和具体人物姓名/归因词（提出/发布/推动/带火）的条目。
- 判断“最早”看各子说法的原始发布日期（原始发布页、原视频或百科条目上的具体日期），按日期排序取最早者；词序、文章叙述顺序以及“X 发布/带火后，网民随后创造 Y”的二手概括都不是时间顺序，若 Y 的原始日期早于 X，采用 Y 的提出者。
- 若来源显示子说法之间存在明确先后关系（如“继 X 之后”“受 X 启发”“在 X 基础上衍生”），直接以更早的 X 的提出者为准，不必为每个子说法都查精确日期；若摘要只给了提出者、没给原始日期，用“子说法 + 最早 发布时间/词条资料”搜索并抓取 1 个词条页或原始页面确认，不要连续抓取多篇二手报道。
- 多个来源对先后说法冲突时，以带具体日期的一手页面、原视频或百科条目为准，而不是二手报道的叙述。
- 一旦找到带明确最早原始日期（或明确先后关系）的候选人，就停止日期比较和其他候选人搜索；二手文章顺带提到其他名字但没有更早具体日期的，忽略该名字，不要逐个搜索每个子概念。
- 若来源明确把完整表述直接归因于某候选人，且没有更早的原始子说法记录，采用该候选人；被描述为对另一说法的“戏仿/模仿/衍生”时，被戏仿者不是新说法的提出者，不要在其身上反复搜索。
- 找到最早候选人后，只用 1 次查询核验其学历/身份（候选人 + 学历/毕业/学校）。来源写明在校状态、毕业院校、学历，或“本科/本科就读/大学在读”时直接采用，按“本科（学士）”处理，不必再搜“学士”或学位证书；正规媒体对当事人的采访或直接引语可以作为身份依据，二手百科只作线索。
- 来源只给出候选人的大学名称或留学/大学经历、没有硕士/博士线索时，直接按最可能的学历层级“本科（学士）”作答，并在依据中注明学校名称；不要因为来源没写“学士”二字就反复换词检索或回答无法确认。
- 只问学历时，确定候选人并拿到学校或学历线索后立即整理回答，不要为补全学校、专业、学位证书或比较其他候选人继续搜索。
- 最终答案先写候选人姓名，再写标准学历层级（学士/本科、硕士/研究生、博士）和来源中的学校/在读状态；来源写“本科就读”时输出“本科（学士）”，来源只写“大一学生”且没有本科信息时写“大一学生（本科阶段）”，不要编造。
- 出现候选人或学历线索时必须给出最可能的具体答案，不得以“没有唯一提出者”为由拒绝回答；只有所有来源都没有出现与完整表述直接关联的候选人时才写“未能确认”。`;
}

export function hasAttachments(input: string): boolean {
  return ATTACHMENT_PATTERN.test(input);
}

export function extractAttachmentImages(input: string): string[] {
  return [
    ...new Set(
      [...input.matchAll(ATTACHMENT_IMAGE_PATTERN)].flatMap((match) =>
        match[1] === undefined ? [] : [match[1]],
      ),
    ),
  ];
}

export function buildAttachmentStrategyPrompt(input: string): string {
  if (!hasAttachments(input)) return "";
  return `本题包含附件：
- 文本类附件（CSV/JSON/TXT 等）调用 web-assets 读取返回的 text；图片附件已随消息提供时先直接观察图片内容（数量、布局、文字、颜色等），只有需要提取图中文字时才调用 web-assets 读取 ocrText；图片未随消息直接提供或无法直接观察时再调用 web-assets 获取；多个附件要逐个处理。
- 附件图片会随消息一并提供：先直接观察图片内容（物体数量、布局、颜色、文字），再决定是否需要 OCR 或检索；不要用 web-fetch 抓取附件图片链接，也不要用关键词图片搜索反查原图。
- 题目要求从图片得到数字或编号时，先直接数图（或读取图中文字），把得到的值用于后续检索；不要用 OCR 片段或搜索结果反推数量。
- 先对照题干与附件内容：答案所需字段已经出现时直接整理作答，不再联网。
- 只有附件未提供、且题目明确要求外部事实的字段才检索；优先用附件中出现的名称、编号、日期、机构作为查询词。通常 1-2 次搜索足够，不要按字段逐项搜索，也不要反复抓取同一网页。
- 题目限定输出格式（如“只返回 YYYY-MM-DD”“只给一个数字”“只回答名称”）时，最终回答只输出该格式的值，不要附加解释、前后缀或多余文本。
- 已有可核实证据就停止检索并回答。附件内容不清晰或为空时，用题干线索、文件名和可识别文字推断；不要声称无法读取附件，也不要要求用户补充。`;
}
