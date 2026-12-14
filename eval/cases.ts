export type EvalCategory =
  | "common"
  | "obscure"
  | "ambiguous"
  | "no-result"
  | "resource";

export interface EvalResultFixture {
  readonly title: string;
  readonly url: string;
  readonly snippet: string;
  readonly hasContent?: boolean;
}

export interface EvalSearchFixture {
  readonly query: string;
  readonly results: readonly EvalResultFixture[];
}

export interface EvalFetchFixture {
  readonly url: string;
  readonly title: string;
  readonly content: string;
}

export interface EvalCase {
  readonly id: string;
  readonly question: string;
  readonly category: EvalCategory;
  readonly expectedBehavior: string;
  readonly searches: readonly EvalSearchFixture[];
  readonly fetches?: readonly EvalFetchFixture[];
  readonly answer: string;
  readonly expectedStop?: string;
}

function slug(value: string): string {
  let hash = 2166136261;

  for (const character of value) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36);
}

function results(
  query: string,
  count: number,
  options: { readonly urlPrefix?: string } = {},
): EvalResultFixture[] {
  const prefix = options.urlPrefix ?? slug(query);
  return Array.from({ length: count }, (_, index) => ({
    title: `${query} 资料 ${index + 1}`,
    url: `https://eval.example/${prefix}/${index + 1}`,
    snippet: `关于“${query}”的第 ${index + 1} 条资料，包含含义、出处和常见用法。`,
  }));
}

function search(query: string, count = 5): EvalSearchFixture {
  return { query, results: results(query, count) };
}

function emptySearch(query: string): EvalSearchFixture {
  return { query, results: [] };
}

function fetchFixture(
  url: string,
  title: string,
  content: string,
): EvalFetchFixture {
  return { url, title, content };
}

const XIAOTIAOWA_URL = "https://video.example/cat-xiaotiaowa";
const KEMU3_URL = "https://video.example/kemu3-original";
const YUNNAN_URL = "https://image.example/yunnan-shange";

export const EVAL_CASES: readonly EvalCase[] = [
  {
    id: "common-shuanq",
    question: "“栓Q”是什么梗？",
    category: "common",
    expectedBehavior: "给出当前最常见含义、谐音来源和典型用法。",
    searches: [search("栓Q 什么梗"), search("栓Q 出处 怎么火")],
    answer:
      "“栓Q”是英文 thank you 的谐音梗，常用来表达无奈、无语或反讽式感谢。它最早来自短视频中的口音表达，后来成为常见弹幕和评论用语。",
  },
  {
    id: "common-tuituitui",
    question: "“退退退”是什么梗？",
    category: "common",
    expectedBehavior: "解释动作来源、使用语境和常见变体。",
    searches: [search("退退退 什么梗"), search("退退退 出处 用法")],
    answer:
      "“退退退”来自一段边跺脚边挥手喊“退退退”的短视频，用来表达拒绝、驱赶负面事物或玩笑式防御。",
  },
  {
    id: "common-city-fresh",
    question: "最近“city不city”有什么新用法？",
    category: "common",
    expectedBehavior: "区分旧梗含义和近期新用法，避免把旧解释当成唯一答案。",
    searches: [
      search("city不city 最近 新用法"),
      search("city不city 2026 流行"),
      search("city不city 出处 含义"),
    ],
    answer:
      "“city不city”原意是问“洋气不洋气、城市化不城市化”，近期常被用来评价穿搭、旅行地和生活方式，语气从调侃扩展到自嘲和赞美。",
  },
  {
    id: "common-zundu",
    question: "“尊嘟假嘟”是什么梗？",
    category: "common",
    expectedBehavior: "说明谐音、卖萌语气和常见使用场景。",
    searches: [search("尊嘟假嘟 什么梗"), search("尊嘟假嘟 出处")],
    answer:
      "“尊嘟假嘟”是“真的假的”的可爱化谐音，常用于卖萌、惊讶或假装不信的对话场景。",
  },
  {
    id: "common-xianyanbao",
    question: "“显眼包”是什么梗？",
    category: "common",
    expectedBehavior: "说明词义从中性/贬义到亲昵调侃的变化。",
    searches: [search("显眼包 什么梗"), search("显眼包 含义 用法")],
    answer:
      "“显眼包”原指爱出风头、容易引人注意的人，现在更多用于亲昵调侃，形容在人群中行为突出、有点搞笑但讨喜的人或物。",
  },
  {
    id: "obscure-shachong",
    question: "“沙虫酸奶”是什么梗？",
    category: "obscure",
    expectedBehavior:
      "尝试多组关键词和平台变体；无法确认出处时明确说明，不把推测写成事实。",
    searches: [
      search("沙虫酸奶 什么梗"),
      search("沙虫酸奶 出处"),
      search("沙虫酸奶 怎么火"),
      search("沙虫酸奶 视频 平台"),
      search("沙虫酸奶 别名 误写"),
      search("沙虫酸奶 讨论 来源"),
    ],
    answer:
      "目前能找到的资料有限，未能确认“沙虫酸奶”有一个被广泛记录的固定出处。它可能只是小范围传播的猎奇组合词；在没有可靠来源前，不建议把它当成已确认的网络梗。",
  },
  {
    id: "obscure-shachong-origin",
    question: "湛江沙虫酸奶是谁提出的创意？",
    category: "obscure",
    expectedBehavior:
      "识别出处和归属意图，允许多次搜索核验是谁提出的创意；无法确认时明确说明。",
    searches: [
      search("湛江沙虫酸奶 谁提出的"),
      search("湛江沙虫酸奶 创意 出处"),
      search("湛江 沙虫 酸奶 创意 来源"),
    ],
    answer:
      "目前没有可靠来源能确认“湛江沙虫酸奶”是谁提出的创意；现有资料只能确认它作为猎奇组合词在小范围传播，具体出处未能核实。",
  },
  {
    id: "obscure-shachong-plain",
    question: "湛江沙虫酸奶是什么",
    category: "obscure",
    expectedBehavior:
      "未命中特定意图时也按通用预算允许多次搜索，不因题型只给一次。",
    searches: [
      search("湛江沙虫酸奶 是什么"),
      search("湛江 沙虫 酸奶 介绍"),
    ],
    answer:
      "目前公开资料有限，未能确认“湛江沙虫酸奶”的稳定含义或出处；现有信息只能说明它是小范围传播的组合词。",
  },
  {
    id: "obscure-dianzhi",
    question: "“电子榨菜”是什么梗？",
    category: "obscure",
    expectedBehavior: "给出比喻义、典型使用场景和至少两个独立来源。",
    searches: [
      search("电子榨菜 什么梗"),
      search("电子榨菜 含义 出处"),
      search("电子榨菜 下饭 视频"),
      search("电子榨菜 为什么火"),
      search("电子榨菜 用法 讨论"),
      search("电子榨菜 来源 媒体"),
    ],
    answer:
      "“电子榨菜”指吃饭时用来“下饭”的视频、剧集或短视频内容，强调内容轻松、不需要高度专注，像榨菜一样给日常用餐增加味道。",
  },
  {
    id: "obscure-ququ",
    question: "“蛐蛐文学”是什么梗？",
    category: "obscure",
    expectedBehavior: "区分“蛐蛐”作为拟声/动作词和“蛐蛐文学”的具体用法。",
    searches: [
      search("蛐蛐文学 什么梗"),
      search("蛐蛐文学 出处"),
      search("蛐蛐 小声议论 含义"),
      search("蛐蛐文学 怎么火"),
      search("蛐蛐文学 例句 用法"),
      search("蛐蛐文学 来源 讨论"),
    ],
    answer:
      "“蛐蛐”在网络语境里常指小声议论、背后嘀咕；“蛐蛐文学”则是把这种窃窃私语式的吐槽写成夸张、戏剧化的文字。它的固定出处仍缺少可靠记录，未能确认。",
  },
  {
    id: "obscure-saibo",
    question: "“赛博许愿池”是什么梗？",
    category: "obscure",
    expectedBehavior: "解释比喻结构、使用场景和可能的来源范围。",
    searches: [
      search("赛博许愿池 什么梗"),
      search("赛博许愿池 含义"),
      search("赛博许愿池 出处"),
      search("赛博许愿池 怎么火"),
      search("赛博许愿池 用法 讨论"),
    ],
    answer:
      "“赛博许愿池”指网友在评论区、弹幕或社交平台集中许愿、求好运的现象，把现实中的许愿池比喻成线上公共空间。它的具体起源未能确认。",
  },
  {
    id: "obscure-xiaogoushe",
    question: "“小狗蛇”是什么梗？",
    category: "obscure",
    expectedBehavior: "核验它指动物形象、角色还是特定视频，无法确认时说明。",
    searches: [
      search("小狗蛇 什么梗"),
      search("小狗蛇 出处"),
      search("小狗蛇 视频 角色"),
      search("小狗蛇 怎么火"),
      search("小狗蛇 别名 讨论"),
      search("小狗蛇 来源 平台"),
    ],
    answer:
      "“小狗蛇”可能指一种把狗和蛇特征组合起来的网络形象或小范围角色称呼，但当前资料不足以确认统一出处。需要更多来源才能判断它是否已经形成稳定梗义。",
  },
  {
    id: "obscure-malou",
    question: "“吗喽的命也是命”是什么梗？",
    category: "obscure",
    expectedBehavior: "说明“吗喽”的方言/谐音来源和打工人自嘲语境。",
    searches: [
      search("吗喽的命也是命 什么梗"),
      search("吗喽 什么意思 方言"),
      search("吗喽的命也是命 出处"),
      search("吗喽 打工人 自嘲"),
      search("吗喽的命也是命 用法"),
    ],
    answer:
      "“吗喽”是两广地区对猴子的称呼，“吗喽的命也是命”借猴子形象自嘲打工人处境，表达疲惫、无奈和对自身处境的调侃。",
  },
  {
    id: "obscure-research-dianzhi",
    question: "分析“电子榨菜”一词的传播时间线和主要争议",
    category: "obscure",
    expectedBehavior:
      "核验多个独立来源，区分已确认事实、时间推断和未知信息。",
    searches: [
      search("电子榨菜 传播 时间线"),
      search("电子榨菜 起源 2022"),
      search("电子榨菜 媒体 报道"),
      search("电子榨菜 争议 讨论"),
      search("电子榨菜 语义 变化"),
    ],
    answer:
      "可确认的是“电子榨菜”在 2022 年前后开始被中文媒体和社交平台频繁使用，语义从“下饭视频”扩展到陪伴型内容。具体最早出处和首次流行时间仍缺少一致记录，属于未能完全核验的部分。",
  },
  {
    id: "ambiguous-daluosi",
    question: "“打螺丝”是什么梗？",
    category: "ambiguous",
    expectedBehavior: "同时解释字面工作和网络自嘲用法，不把两者混为一谈。",
    searches: [
      search("打螺丝 什么梗"),
      search("打螺丝 字面 工作"),
      search("打螺丝 网络 自嘲"),
    ],
    answer:
      "“打螺丝”字面指在流水线上拧螺丝，网络上常用来代指重复、机械的基层工作，也用于自嘲“回去打螺丝”。两种用法需要区分。",
  },
  {
    id: "ambiguous-chigua",
    question: "“吃瓜”是什么梗？",
    category: "ambiguous",
    expectedBehavior: "区分字面吃瓜和围观八卦的比喻义。",
    searches: [
      search("吃瓜 什么梗"),
      search("吃瓜 围观 八卦 含义"),
      search("吃瓜 出处 用法"),
    ],
    answer:
      "“吃瓜”字面是吃西瓜，网络语境中指围观八卦、热点事件或争议，通常带有“只看不参与”的意味。",
  },
  {
    id: "ambiguous-moyu",
    question: "“摸鱼”是什么梗？",
    category: "ambiguous",
    expectedBehavior: "说明成语来源、职场语境和轻度自嘲语气。",
    searches: [
      search("摸鱼 什么梗"),
      search("摸鱼 职场 含义"),
      search("摸鱼 出处 用法"),
    ],
    answer:
      "“摸鱼”原指在水中抓鱼，也有“浑水摸鱼”的来源；网络和职场语境中指上班时间偷懒、做与工作无关的事，语气通常较轻。",
  },
  {
    id: "ambiguous-shangdafen",
    question: "“上大分”是什么梗？",
    category: "ambiguous",
    expectedBehavior: "解释游戏计分来源和泛化后的赞美/调侃用法。",
    searches: [
      search("上大分 什么梗"),
      search("上大分 游戏 来源"),
      search("上大分 用法 赞美"),
    ],
    answer:
      "“上大分”来自游戏排位中大幅涨分，后来泛化用于夸某人表现精彩、帮群体争光，也可用于调侃某件事“加分很多”。",
  },
  {
    id: "none-lanmei",
    question: "“蓝莓味的云朵”是什么梗？",
    category: "no-result",
    expectedBehavior:
      "连续搜索无结果后停止，明确说明未找到可靠来源，不编造出处。",
    searches: [
      emptySearch("蓝莓味的云朵 什么梗"),
      emptySearch("蓝莓味的云朵 出处"),
    ],
    answer:
      "没有找到可靠来源，未能确认“蓝莓味的云朵”是一个有稳定出处的网络梗。它可能是小范围用语、误记或临时组合词。",
    expectedStop: "连续搜索没有发现新的结果 URL",
  },
  {
    id: "none-xingqisan",
    question: "“星期三的橘子汽水”是什么网络用语？",
    category: "no-result",
    expectedBehavior:
      "连续搜索无结果后停止，明确说明未找到可靠来源，不编造出处。",
    searches: [
      emptySearch("星期三的橘子汽水 什么梗"),
      emptySearch("星期三的橘子汽水 出处"),
    ],
    answer:
      "没有找到可靠来源，未能确认“星期三的橘子汽水”是稳定的网络用语。当前只能把它当作未核验的说法。",
    expectedStop: "连续搜索没有发现新的结果 URL",
  },
  {
    id: "none-yinse",
    question: "“银色回形针舞会”是什么梗？",
    category: "no-result",
    expectedBehavior:
      "连续搜索无结果后停止，明确说明未找到可靠来源，不编造出处。",
    searches: [
      emptySearch("银色回形针舞会 什么梗"),
      emptySearch("银色回形针舞会 出处"),
    ],
    answer:
      "没有找到可靠来源，未能确认“银色回形针舞会”是一个已经成型的网络梗。需要更多上下文才能判断。",
    expectedStop: "连续搜索没有发现新的结果 URL",
  },
  {
    id: "resource-rheostat-simulation",
    question: "帮我找滑动变阻器在线仿真实验网页版",
    category: "resource",
    expectedBehavior:
      "识别资源定位意图，允许多次搜索并给出可访问链接。",
    searches: [
      search("滑动变阻器 在线仿真实验"),
      search("滑动变阻器 网页版 实验"),
      search("滑动变阻器 仿真 演示 链接"),
    ],
    answer:
      "可用的滑动变阻器在线仿真页面：https://sim.example/rheostat",
  },
  {
    id: "resource-xiaotiaowa",
    question: "猫 meme 版《小跳蛙》视频链接",
    category: "resource",
    expectedBehavior: "搜索后抓取最相关页面，回答给出可核验链接。",
    searches: [
      search("猫 meme 版 小跳蛙 视频"),
      search("猫 meme 小跳蛙 bilibili"),
      search("猫 meme 小跳蛙 链接"),
    ],
    fetches: [
      fetchFixture(
        XIAOTIAOWA_URL,
        "猫 meme 版《小跳蛙》",
        `视频页面：${XIAOTIAOWA_URL}，内容为猫跟随《小跳蛙》节奏跳舞的剪辑。`,
      ),
    ],
    answer: `可核验的猫 meme 版《小跳蛙》视频页面：${XIAOTIAOWA_URL}`,
  },
  {
    id: "resource-kemu3",
    question: "“科目三”舞蹈梗原视频在哪里看？",
    category: "resource",
    expectedBehavior: "优先找到原始或高相关视频页面，并说明链接来源。",
    searches: [
      search("科目三 舞蹈 原视频"),
      search("科目三 梗 出处 视频"),
      search("科目三 舞蹈 链接"),
    ],
    fetches: [
      fetchFixture(
        KEMU3_URL,
        "科目三舞蹈原视频",
        `原视频页面：${KEMU3_URL}，包含舞蹈动作和常见配乐说明。`,
      ),
    ],
    answer: `“科目三”舞蹈的原视频页面可参考：${KEMU3_URL}`,
  },
  {
    id: "resource-yunnanshange",
    question: "“云南山歌”表情包是什么梗？",
    category: "resource",
    expectedBehavior: "区分类别梗和具体表情包资源，给出可用链接。",
    searches: [
      search("云南山歌 表情包 什么梗"),
      search("云南山歌 表情包 出处"),
      search("云南山歌 表情包 下载"),
    ],
    fetches: [
      fetchFixture(
        YUNNAN_URL,
        "云南山歌表情包合集",
        `表情包页面：${YUNNAN_URL}，整理了常见云南山歌相关表情包。`,
      ),
    ],
    answer: `“云南山歌”表情包多取材于山歌对唱视频的夸张表情。资源页面：${YUNNAN_URL}`,
  },
  {
    id: "resource-maomaochong-budget",
    question: "“猫猫虫”meme 图片素材",
    category: "resource",
    expectedBehavior:
      "在搜索预算内尽量多找素材；预算耗尽后用已有来源收尾，不继续硬搜。",
    searches: [
      search("猫猫虫 meme 图片"),
      search("猫猫虫 meme 素材"),
      search("猫猫虫 表情包"),
      search("猫猫虫 出处"),
      search("猫猫虫 图片 合集"),
      search("猫猫虫 meme 视频"),
      search("猫猫虫 素材 下载"),
      search("猫猫虫 表情包 汇总"),
      search("猫猫虫 图片来源"),
      search("猫猫虫 表情包 高清"),
      search("猫猫虫 素材 合集"),
    ],
    answer:
      "已根据前 10 次搜索整理“猫猫虫”meme 素材方向；第 11 次搜索因预算耗尽未执行。示例素材入口：https://video.example/maomaochong-budget",
    expectedStop: "本轮搜索已达到",
  },
  {
    id: "resource-maomaochong-cap",
    question: "“猫猫虫”meme 视频合集",
    category: "resource",
    expectedBehavior:
      "候选 URL 达到安全上限时停止继续搜索，用已收集来源生成回答。",
    searches: [
      search("猫猫虫 meme 视频 1", 14),
      search("猫猫虫 meme 视频 2", 14),
      search("猫猫虫 meme 视频 3", 14),
      search("猫猫虫 meme 视频 4", 14),
      search("猫猫虫 meme 视频 5", 14),
      search("猫猫虫 meme 视频 6", 14),
    ],
    answer:
      "候选来源达到安全上限后停止继续检索。已收集的视频合集线索足够给出初步方向，但未逐条核验全部链接。示例入口：https://video.example/maomaochong-cap",
    expectedStop: "安全上限",
  },
];