import {
  extractCutoffDate,
  isCountQuestion,
  isOriginQuestion,
} from "../core/runtime/index.js";

export interface EvidenceCompletionDecision {
  readonly reason: string;
}

export interface EvidenceCompletion {
  observe(
    callName: string,
    output: unknown,
    query?: string,
  ): EvidenceCompletionDecision | null;
}

interface OutputChunks {
  readonly titles: string[];
  readonly chunks: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function collectChunks(callName: string, output: unknown): OutputChunks {
  if (!isRecord(output)) {
    return { titles: [], chunks: [] };
  }

  if (callName === "web-search") {
    const titles: string[] = [];
    const chunks: string[] = [];
    const results = Array.isArray(output.results) ? output.results : [];
    for (const item of results) {
      if (!isRecord(item)) {
        continue;
      }
      const source = isRecord(item.source) ? item.source : {};
      const title =
        typeof source.title === "string" ? source.title.trim() : "";
      if (title.length > 0) {
        titles.push(title);
      }
      const parts = [
        title,
        typeof item.snippet === "string" ? item.snippet : "",
        typeof item.summary === "string" ? item.summary : "",
        typeof source.text === "string" ? source.text : "",
      ].filter((part) => part.length > 0);
      if (parts.length > 0) {
        chunks.push(parts.join("\n"));
      }
    }
    return { titles, chunks };
  }

  if (callName === "web-fetch") {
    const source = isRecord(output.source) ? output.source : {};
    const title =
      (typeof output.title === "string" && output.title.trim().length > 0
        ? output.title.trim()
        : typeof source.title === "string"
          ? source.title.trim()
          : "");
    const content =
      typeof output.content === "string"
        ? output.content
        : typeof output.text === "string"
          ? output.text
          : typeof source.text === "string"
            ? source.text
            : "";
    const parts = [title, content].filter((part) => part.length > 0);
    return {
      titles: title.length > 0 ? [title] : [],
      chunks: parts.length > 0 ? [parts.join("\n")] : [],
    };
  }

  return { titles: [], chunks: [] };
}

const COUNT_METRICS: readonly {
  readonly label: string;
  readonly questionPattern: RegExp;
  readonly jsonKeys: readonly string[];
  readonly fieldPatterns: readonly RegExp[];
}[] = [
  {
    label: "回答",
    questionPattern: /回答/u,
    jsonKeys: ["answer_count"],
    fieldPatterns: [
      /回答(?:总数|数量|数)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
      /(?:累计|共|总计)\s*(?:回答|写)?了?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*个?(?:问题|回答)/u,
    ],
  },
  {
    label: "粉丝",
    questionPattern: /粉丝|关注者/u,
    jsonKeys: ["follower_count", "fans_count"],
    fieldPatterns: [
      /(?:粉丝|关注者)(?:总数|数量|数|量)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "关注",
    questionPattern: /关注(?!者)/u,
    jsonKeys: ["following_count"],
    fieldPatterns: [
      /关注(?:总数|数量|数)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "文章",
    questionPattern: /文章|专栏/u,
    jsonKeys: ["articles_count", "article_count"],
    fieldPatterns: [
      /(?:文章|专栏)(?:总数|数量|数)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "获赞",
    questionPattern: /获赞|点赞|\b赞\b/u,
    jsonKeys: ["voteup_count", "like_count", "total_like_count"],
    fieldPatterns: [
      /(?:获赞|点赞)(?:总数|数量|数)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "视频",
    questionPattern: /视频|作品|投稿/u,
    jsonKeys: ["video_count", "videos_count", "submission_count"],
    fieldPatterns: [
      /(?:视频|作品|投稿)(?:总数|数量|数)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "收藏",
    questionPattern: /收藏/u,
    jsonKeys: ["favlists_count", "collection_count"],
    fieldPatterns: [
      /收藏(?:总数|数量|数)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "评论",
    questionPattern: /评论/u,
    jsonKeys: ["comment_count"],
    fieldPatterns: [
      /评论(?:总数|数量|数)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "播放",
    questionPattern: /播放/u,
    jsonKeys: ["play_count", "view_count"],
    fieldPatterns: [
      /(?:播放量|播放次数|播放数)\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "下载",
    questionPattern: /下载/u,
    jsonKeys: ["download_count"],
    fieldPatterns: [
      /(?:下载量|下载次数|下载数)\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "用户",
    questionPattern: /用户|成员/u,
    jsonKeys: ["user_count", "member_count"],
    fieldPatterns: [
      /(?:用户|成员)(?:总数|数量|数|量)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]+)?)\s*(万|亿)?(?![0-9.%])/u,
    ],
  },
  {
    label: "员工",
    questionPattern: /员工/u,
    jsonKeys: ["employee_count"],
    fieldPatterns: [
      /员工(?:总数|数量|人数|数)?\s*[:：=]?\s*(?:约|为|有|共|是)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*(万|亿|人)?(?![0-9.%])/u,
    ],
  },
];

const SUBSET_CONTEXT =
  /(?:编辑推荐|精选|圆桌|日报|分类|年度|本周|本月|其中|仅为|子集)/u;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function genericMetricForQuestion(question: string) {
  const match =
    /(?:多少|几)(?:个|项|次|人|篇|条|位|种|家|部|页|张|台|件|所|门|集|期|届)?\s*([一-龥]{1,6})/u.exec(
      question,
    );
  const noun = match?.[1]?.trim();
  if (noun === undefined || noun.length === 0) {
    return null;
  }
  if (/^(?:钱|元|美元|年|岁|天|月|日|小时|分钟|秒)$/u.test(noun)) {
    return null;
  }
  return {
    label: noun,
    questionPattern: new RegExp(escapeRegExp(noun), "u"),
    jsonKeys: [],
    fieldPatterns: [
      new RegExp(
        `${escapeRegExp(noun)}(?:总数|数量|数)?\\s*[:：=]?\\s*(?:约|为|有|共|是)?\\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\\.[0-9]+)?)\\s*(万|亿)?(?![0-9.%])`,
        "u",
      ),
    ],
  };
}

function metricForQuestion(question: string) {
  return (
    COUNT_METRICS.find((metric) => metric.questionPattern.test(question)) ??
    genericMetricForQuestion(question)
  );
}

function validCountMatch(
  text: string,
  match: RegExpExecArray,
): { readonly display: string } | null {
  const raw = match[1];
  if (raw === undefined) {
    return null;
  }
  const before = text.slice(Math.max(0, match.index - 24), match.index);
  if (SUBSET_CONTEXT.test(before)) {
    return null;
  }
  const unit = match[2] ?? "";
  return { display: `${raw}${unit}` };
}

function findMetricValue(
  text: string,
  metric: NonNullable<ReturnType<typeof metricForQuestion>>,
): string | null {
  for (const key of metric.jsonKeys) {
    const pattern = new RegExp(
      `["']?${escapeRegExp(key)}["']?\\s*[:：=]\\s*["']?([0-9][0-9,]*)(?![0-9.%])`,
      "iu",
    );
    const match = pattern.exec(text);
    if (match?.[1] !== undefined) {
      return match[1].replace(/,/gu, "");
    }
  }

  for (const fieldPattern of metric.fieldPatterns) {
    const flags = fieldPattern.flags.includes("g")
      ? fieldPattern.flags
      : `${fieldPattern.flags}g`;
    const pattern = new RegExp(fieldPattern.source, flags);
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      if (match[0].length === 0) {
        pattern.lastIndex += 1;
        continue;
      }
      const valid = validCountMatch(text, match);
      if (valid !== null) {
        return valid.display;
      }
    }
  }
  return null;
}

interface CountEvidence {
  readonly reason: string;
  readonly text: string;
  readonly label: string;
  readonly value: string;
  readonly sourceKey: string;
}

function detectCountEvidence(
  question: string,
  output: unknown,
): CountEvidence | null {
  const metric = metricForQuestion(question);
  if (metric === null) {
    return null;
  }
  const { chunks } = collectChunks("web-fetch", output);
  const source =
    isRecord(output) && isRecord(output.source) ? output.source : {};
  const url =
    typeof source.url === "string"
      ? source.url
      : isRecord(output) && typeof output.url === "string"
        ? output.url
        : "";
  const metadataDates = [
    isRecord(output) && typeof output.publishedAt === "string"
      ? output.publishedAt
      : "",
    typeof source.publishedAt === "string" ? source.publishedAt : "",
  ].filter((value) => value.length > 0);
  const text = [
    ...chunks,
    url,
    ...metadataDates,
  ]
    .join("\n")
    .replace(/\\_/gu, "_")
    .replace(/\\\*/gu, "*");
  if (chunks.length === 0) {
    return null;
  }
  const value = findMetricValue(text, metric);
  if (value === null) {
    return null;
  }
  const title = chunks[0]?.split("\n", 1)[0]?.trim() ?? "";
  return {
    reason: `已出现数量题目标字段（${metric.label}：${value}），停止继续检索并整理最终答案。`,
    text,
    label: metric.label,
    value,
    sourceKey: url.length > 0 ? url : title,
  };
}

function mentionsCutoffDate(text: string, cutoffDate: string): boolean {
  const [year, month, day] = cutoffDate.split("-");
  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }
  const monthNumber = String(Number(month));
  const dayNumber = String(Number(day));
  const candidates = [
    `${year}年${month}月${day}日`,
    `${year}年${monthNumber}月${dayNumber}日`,
    cutoffDate,
    `${year}/${month}/${day}`,
    `${year}/${monthNumber}/${dayNumber}`,
    `${year}.${month}.${day}`,
    `${year}.${monthNumber}.${dayNumber}`,
    `${year}${month}${day}`,
  ];
  const compact = text.replace(/\s+/gu, "");
  return candidates.some((candidate) => compact.includes(candidate));
}

const CANDIDATE_STOPWORDS = new Set([
  "其实",
  "这是",
  "那是",
  "也是",
  "就是",
  "还是",
  "可是",
  "但是",
  "因为",
  "所以",
  "如果",
  "虽然",
  "然后",
  "而且",
  "并且",
  "或者",
  "不过",
  "只是",
  "还有",
  "没有",
  "不是",
  "可能",
  "应该",
  "需要",
  "可以",
  "一个",
  "一位",
  "一名",
  "这个",
  "那个",
  "这些",
  "那些",
  "我们",
  "你们",
  "他们",
  "她们",
  "自己",
  "本人",
  "对方",
  "大家",
  "网友",
  "博主",
  "作者",
  "主播",
  "媒体",
  "官方",
  "视频",
  "内容",
  "观点",
  "理论",
  "说法",
  "学历",
  "学位",
  "大学",
  "学院",
  "本科",
  "硕士",
  "博士",
  "研究生",
  "学生",
  "大学生",
  "高中生",
  "毕业生",
  "英语",
  "健身",
  "抖音",
  "知乎",
  "微博",
  "百科",
  "网络",
  "中国",
  "美国",
  "男性",
  "女性",
  "男生",
  "女生",
  "男人",
  "女人",
  "人物",
  "个人",
  "账号",
  "主页",
  "资料",
  "最早",
  "首次",
  "提出",
  "发布",
  "创作",
  "带火",
  "推广",
  "宣扬",
  "认为",
  "表示",
  "相关",
  "最新",
  "目前",
  "现在",
  "当时",
  "之后",
  "随后",
  "后来",
  "此前",
  "近日",
  "今天",
  "昨天",
  "今年",
  "去年",
  "明年",
  "来源",
  "出处",
  "原视频",
  "原帖",
  "请问",
  "什么",
  "怎么",
  "为什么",
  "哪里",
  "哪个",
  "哪些",
  "如何",
  "多少",
  "是否",
  "已经",
  "正在",
  "进行",
  "通过",
  "根据",
  "对于",
  "关于",
  "以及",
  "等等",
  "发布时间",
  "发布日期",
  "更新时间",
  "创建时间",
  "简介",
  "资料",
  "个人资料",
  "教育经历",
  "工作经历",
  "早年经历",
  "视频内容",
  "相关视频",
  "相关阅读",
  "延伸阅读",
  "责任编辑",
  "原标题",
  "文章来源",
  "图片来源",
  "更多",
  "点击",
  "查看",
  "来自",
  "特稿",
  "专稿",
  "快讯",
  "独家",
  "深度",
  "观察",
  "评论",
  "专访",
  "对话",
  "直播",
  "现场",
  "图集",
  "组图",
  "实录",
  "综述",
  "社论",
  "专栏",
  "专题",
  "榜单",
  "排名",
  "名单",
  "全文",
  "详情",
  "揭秘",
  "曝光",
  "回应",
  "热议",
  "刷屏",
  "走红",
  "爆火",
  "盘点",
  "解读",
  "分析",
  "调查",
  "通讯",
  "特约",
]);

const GENERIC_NAME_PARTS = [
  "理论",
  "观点",
  "说法",
  "网络",
  "视频",
  "博主",
  "网友",
  "作者",
  "主播",
  "媒体",
  "官方",
  "学历",
  "学位",
  "大学",
  "学院",
  "本科",
  "硕士",
  "博士",
  "学生",
  "学校",
  "英语",
  "健身",
  "抖音",
  "知乎",
  "百科",
  "账号",
  "主页",
  "资料",
  "内容",
  "作品",
  "问题",
  "方法",
  "技术",
  "产品",
  "公司",
  "品牌",
  "团队",
  "项目",
  "平台",
  "用户",
  "粉丝",
  "记者",
  "编辑",
  "教授",
  "老师",
  "专家",
  "学者",
  "医生",
  "律师",
  "导演",
  "演员",
  "歌手",
  "作家",
  "科学家",
  "企业家",
  "提出者",
  "发布者",
  "创作者",
  "创始人",
  "发布",
  "时间",
  "日期",
  "信息",
  "经历",
  "标题",
  "链接",
  "网页",
  "报道",
  "新闻",
  "频道",
  "栏目",
  "合集",
  "专题",
  "数据",
  "统计",
  "结果",
  "答案",
  "原因",
  "背景",
  "情况",
  "方面",
  "部分",
  "方式",
  "领域",
  "行业",
  "市场",
  "地址",
  "名称",
  "名字",
  "身份",
  "特稿",
  "专稿",
  "快讯",
  "独家",
  "观察",
  "评论",
  "专访",
  "对话",
  "直播",
  "现场",
  "图集",
  "组图",
  "实录",
  "综述",
  "社论",
  "专栏",
  "专题",
  "榜单",
  "排名",
  "名单",
  "全文",
  "详情",
  "揭秘",
  "曝光",
  "回应",
  "热议",
  "刷屏",
  "走红",
  "爆火",
  "盘点",
  "解读",
  "分析",
  "调查",
  "通讯",
  "特约",
];

function cleanCandidateName(raw: string | undefined): string | null {
  if (raw === undefined) {
    return null;
  }
  let name = raw.replace(/^[@＠\s]+|[\s]+$/gu, "");
  const prefixes = [
    "知名",
    "网络",
    "抖音",
    "视频",
    "英语",
    "健身",
    "b站",
    "B站",
    "微博",
    "知乎",
    "小红书",
    "博主",
    "UP主",
    "up主",
    "网友",
    "作者",
    "主播",
    "提出者",
    "创作者",
    "创始人",
    "发布者",
  ];
  for (const prefix of prefixes) {
    if (
      name.startsWith(prefix) &&
      name.length - prefix.length >= 2
    ) {
      name = name.slice(prefix.length);
    }
  }
  if (!/^[一-龥]{2,4}$/u.test(name)) {
    return null;
  }
  if (CANDIDATE_STOPWORDS.has(name)) {
    return null;
  }
  if (GENERIC_NAME_PARTS.some((part) => name.includes(part))) {
    return null;
  }
  if (/^[据称消息报道公开资料目前现在据悉相传传说这那此该其]/u.test(name)) {
    return null;
  }
  if (/[的是了着过吗呢吧啊等说称表将把被从对向]/u.test(name)) {
    return null;
  }
  return name;
}

interface CandidateExtraction {
  readonly all: Set<string>;
  readonly attributed: Set<string>;
  readonly strong: Set<string>;
}

function extractCandidatesFromText(text: string): CandidateExtraction {
  const all = new Set<string>();
  const attributed = new Set<string>();
  const strong = new Set<string>();
  const add = (
    raw: string | undefined,
    options: { attributed?: boolean; strong?: boolean } = {},
  ): void => {
    const name = cleanCandidateName(raw);
    if (name === null) {
      return;
    }
    all.add(name);
    if (options.attributed === true) {
      attributed.add(name);
    }
    if (options.strong === true) {
      strong.add(name);
    }
  };

  for (const match of text.matchAll(
    /(?:博主|UP主|up主|网友|作者|提出者|创作者|创始人|发布者|主播)\s*[@＠]?\s*([一-龥]{2,4})(?=是|为|提出|发布|创作|首创|创始|独创|带火|发明|宣扬|推广|和|与|及|的|在|曾|[，,。；;：:\s]|$)/gu,
  )) {
    add(match[1]);
  }

  for (const match of text.matchAll(
    /(?:^|[，。；;：:、\s（("“])([一-龥]{2,4})(?:最早|首次|首个|首先)?(?:提出|发布|创作|首创|创始|独创|带火|发明)/gu,
  )) {
    const start = match.index ?? 0;
    const nameStart = start + match[0].indexOf(match[1] ?? "");
    const around = text.slice(
      Math.max(0, nameStart - 20),
      nameStart + match[0].length + 24,
    );
    const isStrong =
      /(?:最早|首次|首个|首先|开创|创始人|提出者)/u.test(around);
    add(match[1], { attributed: true, strong: isStrong });
  }

  for (const match of text.matchAll(
    /由\s*[@＠]?\s*([一-龥]{2,4})(?=提出|发布|创作|首创|创始|独创|带火|发明|宣扬|推广)/gu,
  )) {
    add(match[1], { attributed: true });
  }

  for (const match of text.matchAll(
    /(?:^|[，。；;：:、\s（("“])([一-龥]{2,4})(?=毕业于|就读于|曾就读于)/gu,
  )) {
    add(match[1]);
  }

  for (const match of text.matchAll(
    /(?:^|[，。；;：:、\s（("“])([一-龥]{2,4})(?=(?:是|为)(?:[A-Z]{3,6}|[一-龥]{2,8}(?:大学|学院)|本科|硕士|博士|大学生|在读))/gu,
  )) {
    add(match[1]);
  }

  for (const match of text.matchAll(
    /(?:大学生|学生|博主|网友|作者|主播|男子|女子|小伙|女孩|男生|女生|当事人|创始人|负责人|教授|老师|医生|律师|专家|学者)\s*([一-龥]{2,4})(?=\d{1,2}月|20\d{2}年|\d{1,2}日|近日|日前|今年|去年|发布|提出|表示|称|在|曾|的|是|[，,。；;：:\s]|$)/gu,
  )) {
    add(match[1]);
  }

  return { all, attributed, strong };
}

function extractTitleCandidates(title: string): string[] {
  const match =
    /^\s*([一-龥]{2,4})(?:[A-Za-z][A-Za-z0-9_.\- ]{0,30})?\s*(?:的个人空间|的个人主页|个人资料|谈|说)/u.exec(
      title,
    );
  const name = cleanCandidateName(match?.[1]);
  return name === null ? [] : [name];
}

const QUERY_STOP_TERMS = [
  "学历",
  "学位",
  "毕业",
  "院校",
  "学校",
  "大学",
  "本科",
  "硕士",
  "博士",
  "研究生",
  "专业",
  "简介",
  "资料",
  "个人",
  "介绍",
  "是谁",
  "哪位",
  "提出者",
  "最早",
  "出处",
  "来源",
  "视频",
  "博主",
  "抖音",
  "b站",
  "B站",
  "知乎",
  "微博",
  "百度百科",
  "百科",
  "留美",
  "留学",
  "在读",
  "主页",
];

function extractQueryCandidates(
  query: string,
  normalizedQuestion: string,
  corpus: string,
): string[] {
  const names: string[] = [];
  const tokens = query.split(/[\s,，、;；|｜/]+/u);
  for (const token of tokens) {
    let stripped = token.trim();
    for (const term of QUERY_STOP_TERMS) {
      stripped = stripped.split(term).join("");
    }
    stripped = stripped.replace(/["“”'‘’（）()]/gu, "");
    if (stripped.length === 0) {
      continue;
    }
    const name = cleanCandidateName(stripped);
    if (name === null) {
      continue;
    }
    const normalizedName = name.toLowerCase();
    if (
      normalizedQuestion.includes(normalizedName) ||
      !corpus.includes(name)
    ) {
      continue;
    }
    names.push(name);
  }
  return names;
}

const EDUCATION_QUESTION_PATTERN =
  /(?:学历|学位|毕业于|毕业院校|哪个学校|什么学校|哪所大学|就读|几本|文凭)/u;

const EDUCATION_CLUE =
  /本科|学士|硕士|研究生|博士|大专|专科|毕业(?:于|自)|就读(?:于)?|在读|留学|留美|高学历|高材生|名校|大学|学院|University|College|\b[A-Z]{3,6}\b/gu;

const EDUCATION_ACRONYM_STOPWORDS = new Set([
  "THE",
  "AND",
  "FOR",
  "YOU",
  "UP",
  "AI",
  "IT",
  "TV",
  "APP",
  "ID",
  "IP",
  "PC",
  "CEO",
  "CFO",
  "CTO",
  "COO",
  "API",
  "URL",
  "HTTP",
  "HTTPS",
  "HTML",
  "CSS",
  "JSON",
  "PDF",
  "CSV",
  "TXT",
  "JPG",
  "PNG",
  "GIF",
  "MP4",
  "VIP",
  "USB",
  "CPU",
  "GPU",
  "RAM",
  "ROM",
  "FAQ",
  "DIY",
  "VLOG",
  "POV",
  "BGM",
  "NBA",
  "CBA",
  "FIFA",
  "UFC",
  "LOL",
  "PUBG",
  "MVP",
]);

function findEducationClue(
  text: string,
  candidate: string,
): string | null {
  let searchFrom = 0;
  while (searchFrom < text.length) {
    const index = text.indexOf(candidate, searchFrom);
    if (index < 0) {
      break;
    }
    searchFrom = index + candidate.length;
    const windowStart = Math.max(0, index - 100);
    const windowEnd = Math.min(
      text.length,
      index + candidate.length + 220,
    );
    const window = text.slice(windowStart, windowEnd);
    const pattern = new RegExp(
      EDUCATION_CLUE.source,
      EDUCATION_CLUE.flags,
    );
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(window)) !== null) {
      const clue = match[0];
      if (
        /^[A-Z]{3,6}$/u.test(clue) &&
        EDUCATION_ACRONYM_STOPWORDS.has(clue)
      ) {
        continue;
      }
      const before = window.slice(
        Math.max(0, match.index - 12),
        match.index,
      );
      const after = window.slice(
        match.index + clue.length,
        match.index + clue.length + 10,
      );
      const negated =
        /(?:未(?:公开|披露|透露|提及|说明|知)|没有(?:公开|透露|提及)|不详|不明|无法确认|未知)/u.test(
          before + after,
        ) ||
        /(?:没有|无|并非|不是|未获|未取得|没上过|未上过|没有上过)\s*$/u.test(
          before,
        ) ||
        /^(?:未公开|不详|未知|不明)/u.test(after);
      if (!negated) {
        return clue;
      }
    }
  }
  return null;
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

export function createEvidenceCompletion(
  originalQuestion: string,
): EvidenceCompletion {
  const countQuestion = isCountQuestion(originalQuestion);
  const cutoffDate = extractCutoffDate(originalQuestion);
  const originQuestion = isOriginQuestion(originalQuestion);
  const educationQuestion = EDUCATION_QUESTION_PATTERN.test(
    originalQuestion,
  );
  const normalizedQuestion = normalizeForMatch(originalQuestion);
  const candidates = new Set<string>();
  const countSourcesByValue = new Map<string, Set<string>>();
  const attributionObservations = new Map<string, Set<number>>();
  const strongAttributed = new Set<string>();
  let discoveredText = "";
  let observationId = 0;

  if (!countQuestion && !originQuestion) {
    return { observe: () => null };
  }

  return {
    observe: (callName, output, query) => {
      if (callName !== "web-search" && callName !== "web-fetch") {
        return null;
      }

      if (countQuestion) {
        // 搜索结果摘要可能是旧索引值，数量题只在抓取到的正文/结构化结果中收尾。
        if (callName !== "web-fetch") {
          return null;
        }
        const evidence = detectCountEvidence(originalQuestion, output);
        if (evidence === null) {
          return null;
        }
        // 带截止日期的题：实时接口值不等于截止日值，需继续寻找带日期或快照的证据。
        if (cutoffDate !== null) {
          if (mentionsCutoffDate(evidence.text, cutoffDate)) {
            return { reason: evidence.reason };
          }
          const sources =
            countSourcesByValue.get(evidence.value) ?? new Set<string>();
          sources.add(evidence.sourceKey);
          countSourcesByValue.set(evidence.value, sources);
          const values = [...countSourcesByValue.keys()];
          if (values.length >= 2) {
            return {
              reason: `带截止日期的数量题出现多个未标日期候选值（${evidence.label}：${values.join("、")}），停止继续检索并按较早/较小的累计值口径作答。`,
            };
          }
          if (sources.size >= 2) {
            return {
              reason: `多个抓取结果一致给出数量字段（${evidence.label}：${evidence.value}），停止继续检索并整理最终答案。`,
            };
          }
          return null;
        }
        return { reason: evidence.reason };
      }

      const { titles, chunks } = collectChunks(callName, output);
      if (chunks.length === 0 && titles.length === 0) {
        return null;
      }
      observationId += 1;
      const corpus = `${discoveredText}\n${chunks.join("\n")}`;
      discoveredText = corpus;
      if (discoveredText.length > 200_000) {
        discoveredText = discoveredText.slice(-200_000);
      }

      if (query !== undefined && query.trim().length > 0) {
        for (const name of extractQueryCandidates(
          query,
          normalizedQuestion,
          discoveredText,
        )) {
          candidates.add(name);
        }
      }

      for (const title of titles) {
        for (const name of extractTitleCandidates(title)) {
          candidates.add(name);
        }
      }

      for (const chunk of chunks) {
        const extraction = extractCandidatesFromText(chunk);
        for (const name of extraction.all) {
          candidates.add(name);
        }
        for (const name of extraction.attributed) {
          const observations =
            attributionObservations.get(name) ?? new Set<number>();
          observations.add(observationId);
          attributionObservations.set(name, observations);
        }
        for (const name of extraction.strong) {
          strongAttributed.add(name);
        }
      }

      if (educationQuestion) {
        for (const chunk of chunks) {
          for (const candidate of candidates) {
            if (!chunk.includes(candidate)) {
              continue;
            }
            const clue = findEducationClue(chunk, candidate);
            if (clue !== null) {
              return {
                reason: `已出现出处题目标字段（候选人：${candidate}，学历/学校线索：${clue}），停止继续检索并整理最终答案。`,
              };
            }
          }
        }
        return null;
      }

      for (const candidate of candidates) {
        const observations =
          attributionObservations.get(candidate)?.size ?? 0;
        if (observations >= 2 || strongAttributed.has(candidate)) {
          return {
            reason: `已出现出处题目标字段（候选人：${candidate}），停止继续检索并整理最终答案。`,
          };
        }
      }
      return null;
    },
  };
}
