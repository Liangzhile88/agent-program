import { describe, expect, it } from "vitest";

import {
  buildQuestionStrategyPrompt,
  classifyQuestion,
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
});
