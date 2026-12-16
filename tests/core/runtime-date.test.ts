import { describe, expect, it } from "vitest";

import {
  buildRuntimeDatePrompt,
  resolveRuntimeDate,
} from "../../src/core/runtime/index.js";

describe("runtime date context", () => {
  it("formats the local runtime date with timezone and offset", () => {
    const info = resolveRuntimeDate(new Date(2026, 11, 16, 8, 30));

    expect(info).not.toBeNull();
    expect(info?.date).toBe("2026-12-16");
    expect(info?.utcOffset).toMatch(/^UTC[+-]\d{2}:\d{2}$/);
    expect(info?.timeZone.length).toBeGreaterThan(0);
  });

  it("updates the prompt when the runtime clock moves to another day", () => {
    const first = buildRuntimeDatePrompt(new Date(2026, 11, 16, 23, 59));
    const second = buildRuntimeDatePrompt(new Date(2026, 11, 17, 0, 1));

    expect(first).toContain("当前日期是 2026-12-16");
    expect(first).toContain("过去、今天还是未来");
    expect(first).toContain("实时");
    expect(first).toContain("当前值");
    expect(first).toContain("不得把它写成截止日的精确值");
    expect(second).toContain("当前日期是 2026-12-17");
    expect(second).not.toContain("2026-12-16");
  });

  it("forbids treating live values as cutoff values when the date is unavailable", () => {
    for (const now of [null, new Date(Number.NaN)]) {
      const prompt = buildRuntimeDatePrompt(now);

      expect(prompt).toContain("运行时当前日期不可用");
      expect(prompt).toContain("不得把实时");
      expect(prompt).toContain("截止日精确值");
      expect(prompt).toContain("当前值");
    }
  });
});
