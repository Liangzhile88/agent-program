import { describe, expect, it } from "vitest";

import {
  buildAppSystemPrompt,
  DEFAULT_SYSTEM_PROMPT,
  PROMPT_VERSION,
} from "../../src/app/prompt.js";

describe("default system prompt", () => {
  it("keeps evidence and uncertainty boundaries explicit", () => {
    expect(PROMPT_VERSION).toBe("1");
    expect(DEFAULT_SYSTEM_PROMPT).toContain("已确认事实");
    expect(DEFAULT_SYSTEM_PROMPT).toContain("因果假设");
    expect(DEFAULT_SYSTEM_PROMPT).toContain("未实际调用");
  });

  it("adds web-search and web-fetch instructions when enabled", () => {
    const prompt = buildAppSystemPrompt("基础提示", true, true);

    expect(prompt).toContain("web-search");
    expect(prompt).toContain("web-fetch");
    expect(prompt).toContain("web-assets");
  });
});
