import { describe, expect, it } from "vitest";

import {
  ANSWER_FORMAT_POLICY,
  buildAppSystemPrompt,
  DEFAULT_SYSTEM_PROMPT,
  ONE_TURN_ANSWER_POLICY,
  PROMPT_VERSION,
  WEB_MEME_SYSTEM_PROMPT,
} from "../../src/app/prompt.js";

describe("default system prompt", () => {
  it("keeps evidence and uncertainty boundaries explicit", () => {
    expect(PROMPT_VERSION).toBe("4");
    expect(DEFAULT_SYSTEM_PROMPT).toContain("已确认事实");
    expect(DEFAULT_SYSTEM_PROMPT).toContain("因果假设");
    expect(DEFAULT_SYSTEM_PROMPT).toContain("未实际调用");
    expect(DEFAULT_SYSTEM_PROMPT).toContain("网络梗");
  });

  it("adds web-search and web-fetch instructions when enabled", () => {
    const prompt = buildAppSystemPrompt("基础提示", true, true);

    expect(prompt).toContain("web-search");
    expect(prompt).toContain("web-fetch");
    expect(prompt).toContain("web-assets");
    expect(prompt).toContain(ONE_TURN_ANSWER_POLICY);
    expect(prompt).toContain("不要向用户反问澄清");
    expect(prompt).toContain(ANSWER_FORMAT_POLICY);
    expect(prompt).toContain("不要使用 Markdown 表格");
    expect(prompt).toContain(WEB_MEME_SYSTEM_PROMPT);
    expect(prompt).toContain("原梗词作为检索锚点");
  });
});
