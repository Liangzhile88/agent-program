import { describe, expect, it } from "vitest";

import {
  buildAttachmentStrategyPrompt,
  buildCountStrategyPrompt,
  buildCutoffDateStrategyPrompt,
  buildOriginStrategyPrompt,
  buildQuestionStrategyPrompt,
  classifyQuestion,
  extractAttachmentImages,
  extractCutoffDate,
  hasAttachments,
  isCountQuestion,
  isOriginQuestion,
} from "../../src/core/runtime/index.js";

describe("question policy", () => {
  it("routes stable knowledge to direct answering", () => {
    expect(classifyQuestion("解释一下 JavaScript 的 async 原理").kind).toBe(
      "direct",
    );
    expect(classifyQuestion("如何发布一个 npm 包").kind).toBe("direct");
    expect(classifyQuestion("SemVer 版本号规则是什么").kind).toBe("direct");
  });

  it("routes comparisons to research analysis without fresh search", () => {
    const profile = classifyQuestion(
      "TypeScript 的 type 和 interface 有什么区别",
    );

    expect(profile.kind).toBe("research");
    expect(profile.needsFreshSearch).toBe(false);
  });

  it("routes memes to a dedicated research strategy", () => {
    const profile = classifyQuestion("这个网络梗是什么意思");

    expect(profile.kind).toBe("meme");
    expect(profile.needsFreshSearch).toBe(true);
  });

  it("routes fresh non-meme questions to fresh research", () => {
    expect(classifyQuestion("今天有什么 AI 新闻").kind).toBe("fresh");
    expect(classifyQuestion("张铁牛在网络上指的是谁").kind).toBe("fresh");
  });

  it("routes link and resource requests to a dedicated resource strategy", () => {
    expect(
      classifyQuestion("帮我找滑动变阻器在线仿真实验网页版").kind,
    ).toBe("resource");
    expect(classifyQuestion("这个软件在哪里下载").kind).toBe("resource");
    expect(classifyQuestion("求科目三原视频链接").kind).toBe("resource");
  });

  it("routes origin and attribution questions to research", () => {
    expect(
      classifyQuestion("湛江沙虫酸奶是谁提出的创意？").kind,
    ).toBe("research");
    expect(classifyQuestion("沙虫酸奶的出处是什么").kind).toBe("research");
  });

  it("lets research intent override resource keywords", () => {
    expect(
      classifyQuestion("分析这个视频链接背后的争议").kind,
    ).toBe("research");
  });

  it("does not treat linker errors as resource requests", () => {
    expect(classifyQuestion("C++ 链接错误怎么解决").kind).toBe("direct");
  });

  it("builds meme queries for meaning, origin and spread", () => {
    const prompt = buildQuestionStrategyPrompt(
      classifyQuestion("沙虫酸奶这个梗怎么火的"),
    );

    expect(prompt).toContain("什么意思");
    expect(prompt).toContain("出处");
    expect(prompt).toContain("不要因为同名人物");
  });

  it("never asks the user for another clarification round", () => {
    const prompt = buildQuestionStrategyPrompt(
      classifyQuestion("最近这个事件为什么引发争议"),
    );

    expect(prompt).toContain("不向用户反问");
    expect(prompt).not.toContain("先询问用户");
  });

  it("adds an OCR strategy when the question has an attachment image", () => {
    const prompt = buildAttachmentStrategyPrompt(
      "请根据附件回答：![附件 1](https://example.com/assets/0?ticket=abc)",
    );

    expect(prompt).toContain("web-assets");
    expect(prompt).toContain("ocrText");
    expect(prompt).toContain("先直接观察图片内容");
    expect(prompt).toContain("只有需要提取图中文字时才调用 web-assets");
    expect(prompt).toContain("不要用 web-fetch 抓取附件图片链接");
    expect(prompt).toContain("只输出该格式的值");
    expect(buildAttachmentStrategyPrompt("普通问题")).toBe("");
  });

  it("extracts unique attachment image urls for multimodal input", () => {
    expect(
      extractAttachmentImages(
        [
          "![附件 1](https://example.com/assets/a.png)",
          "![附件 2](https://example.com/assets/a.png)",
          "[附件 3](https://example.com/assets/b.csv)",
        ].join("\n"),
      ),
    ).toEqual(["https://example.com/assets/a.png"]);
    expect(extractAttachmentImages("没有附件的普通问题")).toEqual([]);
  });

  it("treats labeled file attachments as attachments", () => {
    const prompt = buildAttachmentStrategyPrompt(
      "核对发票金额和清单是否一致。\n[附件 2](https://example.com/items.csv)",
    );

    expect(hasAttachments("[附件 2](https://example.com/items.csv)")).toBe(
      true,
    );
    expect(prompt).toContain("web-assets");
    expect(prompt).toContain("text");
    expect(prompt).toContain("图片搜索");
  });

  it("distinguishes total counts from qualified subsets", () => {
    const prompt = buildCountStrategyPrompt(
      "截止到 2026年12月9日，某创作者共计回答多少个问题？",
    );

    expect(prompt).toContain("总量字段");
    expect(prompt).toContain("累计总量字段");
    expect(prompt).toContain("子集");
    expect(prompt).toContain("稳定标识");
    expect(prompt).toContain("截止日期");
    expect(prompt).toContain("当前值");
    expect(prompt).toContain("公开 API");
    expect(prompt).toContain("结构化端点");
    expect(prompt).toContain("不依赖针对特定网站的记忆路径");
    expect(prompt).toContain("明确数字");
    expect(prompt).toContain("本题带明确截止日期");
    expect(prompt).toContain("公开主页/内容列表页/分页子页");
    expect(prompt).toContain("缓存快照");
    expect(prompt).toContain("实时接口");
    expect(prompt).toContain("不要通过反复增删查询参数");
    expect(prompt).toContain("较小的较早累计值");
    expect(prompt).not.toContain("zhihu.com");
    expect(prompt).not.toContain("answer_count");
  });

  it("only adds cutoff snapshot rules to dated count questions", () => {
    expect(extractCutoffDate("截止到 2026年12月9日，某创作者共计回答多少个问题？"))
      .toBe("2026-12-09");
    expect(extractCutoffDate("截至2025-03-01，某账号共发布多少条内容？"))
      .toBe("2025-03-01");
    expect(extractCutoffDate("某账号共计发布多少条内容？")).toBeNull();
    expect(extractCutoffDate("截止到 2026年13月1日，某账号共有多少条内容？"))
      .toBeNull();

    const undated = buildCountStrategyPrompt("某创作者共计回答多少个问题？");
    expect(undated).toContain("本题是数量统计题");
    expect(undated).not.toContain("本题带明确截止日期");
    expect(
      buildCountStrategyPrompt("截止到 2025年3月1日，某创作者共计回答多少个问题？"),
    ).toContain("本题带明确截止日期（2025-03-01）");
  });

  it("detects count questions without matching prices", () => {
    expect(
      isCountQuestion("截止到 2026年12月9日，某创作者共计回答多少个问题？"),
    ).toBe(true);
    expect(isCountQuestion("这个软件多少钱")).toBe(false);
    expect(isCountQuestion("某公司 上市开支是多少美元")).toBe(false);
  });

  it("adds whole-phrase origin disambiguation for attribution questions", () => {
    const prompt = buildOriginStrategyPrompt(
      "“甲说法 乙说法 丙说法”这个网络观点最早提出者的学历",
    );

    expect(prompt).toContain("完整表述");
    expect(prompt).toContain("子概念");
    expect(prompt).toContain("原始");
    expect(prompt).toContain("学历");
    expect(prompt).toContain("直接归因");
    expect(prompt).toContain("随后");
    expect(prompt).toContain("戏仿");
    expect(prompt).toContain("在校");
    expect(prompt).toContain("正规媒体");
    expect(prompt).toContain("拒绝回答");
    expect(prompt).toContain("立即整理回答");
    expect(prompt).toContain("原始发布日期");
    expect(prompt).toContain("词序");
    expect(prompt).toContain("本科（学士）");
    expect(prompt).toContain("学士/本科");
    expect(prompt).toContain("本科阶段");
    expect(prompt).not.toContain("X 就是完整说法的起点");
    expect(buildOriginStrategyPrompt("今天有什么 AI 新闻")).toBe("");
    expect(
      buildOriginStrategyPrompt("“某网络说法”的出处是什么"),
    ).toContain("完整表述");
  });

  it("detects origin attribution questions", () => {
    expect(
      isOriginQuestion("“甲说法 乙说法 丙说法”这个网络观点最早提出者的学历"),
    ).toBe(true);
    expect(isOriginQuestion("“某网络说法”的出处是什么")).toBe(true);
    expect(isOriginQuestion("今天有什么 AI 新闻")).toBe(false);
  });

  it("does not treat price questions as count questions", () => {
    expect(buildCountStrategyPrompt("这个软件多少钱")).toBe("");
    expect(
      buildCountStrategyPrompt("某公司上市开支是多少美元"),
    ).toBe("");
  });

  it("adds cutoff evidence alignment rules to any dated question", () => {
    const prompt = buildCutoffDateStrategyPrompt(
      "截至2025年3月1日，某公司CEO是谁？",
    );

    expect(prompt).toContain("本题带明确截止日期（2025-03-01）");
    expect(prompt).toContain("快照/存档/页面历史/历史版本/缓存");
    expect(prompt).toContain("filters.publishedBefore");
    expect(prompt).toContain("证据日期");
    expect(prompt).toContain("运行时当前值");
    expect(prompt).toContain("当前值");
    expect(prompt).toContain("不得写成截止日的精确值");
    expect(prompt).not.toContain("zhihu.com");
    expect(prompt).not.toContain("answer_count");
    expect(buildCutoffDateStrategyPrompt("某公司CEO是谁？")).toBe("");
  });
});
