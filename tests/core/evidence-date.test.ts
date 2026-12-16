import { describe, expect, it } from "vitest";

import {
  extractEvidenceDateClues,
  mergeEvidenceDateClues,
  normalizeEvidenceDate,
} from "../../src/core/runtime/index.js";

describe("evidence date clues", () => {
  it("normalizes common date formats and rejects invalid dates", () => {
    expect(normalizeEvidenceDate("2026年12月9日")).toBe("2026-12-09");
    expect(normalizeEvidenceDate("2026/12/09")).toBe("2026-12-09");
    expect(normalizeEvidenceDate("2026-12-09T08:30:00+08:00")).toBe(
      "2026-12-09",
    );
    expect(normalizeEvidenceDate("2026-02-30")).toBeNull();
    expect(normalizeEvidenceDate("没有日期")).toBeNull();
  });

  it("extracts Chinese dates with surrounding data context", () => {
    const clues = extractEvidenceDateClues(
      "截至2026年12月9日，累计回答 21477 个问题；页面今天显示 21526。",
    );

    expect(clues).toHaveLength(1);
    expect(clues[0]?.date).toBe("2026-12-09");
    expect(clues[0]?.context).toContain("21477");
  });

  it("retains dates from structured API responses", () => {
    const clues = extractEvidenceDateClues(
      '{"answer_count":21477,"updated_at":"2026-12-09T00:00:00Z","as_of":"2026-12-08"}',
      4,
    );

    expect(clues.map((clue) => clue.date)).toEqual(
      expect.arrayContaining(["2026-12-09", "2026-12-08"]),
    );
    expect(
      clues.find((clue) => clue.date === "2026-12-09")?.context,
    ).toContain("updated_at");
  });

  it("deduplicates merged clues and ignores invalid entries", () => {
    const merged = mergeEvidenceDateClues(
      [{ date: "2026-12-09", context: "截至 2026-12-09 回答 100" }],
      [
        { date: "2026-12-09", context: "截至 2026-12-09 回答 100" },
        { date: "not-a-date", context: "无效" },
      ],
    );

    expect(merged).toEqual([
      { date: "2026-12-09", context: "截至 2026-12-09 回答 100" },
    ]);
  });
});
