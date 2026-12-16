import { describe, expect, it } from "vitest";

import { researchBudgetFor } from "../../src/app/research-budget.js";

describe("researchBudgetFor", () => {
  it("gives research questions ten search attempts", () => {
    expect(researchBudgetFor("meme").maxSearchCalls).toBe(10);
    expect(researchBudgetFor("research").maxSearchCalls).toBe(10);
    expect(researchBudgetFor("direct").maxSearchCalls).toBe(8);
    expect(researchBudgetFor("fresh").maxSearchCalls).toBe(8);
    expect(researchBudgetFor("resource").maxSearchCalls).toBe(8);
  });

  it("starts with fewer search calls and extends them on progress", () => {
    expect(researchBudgetFor("direct").initialSearchCalls).toBe(4);
    expect(researchBudgetFor("fresh").initialSearchCalls).toBe(4);
    expect(researchBudgetFor("resource").initialSearchCalls).toBe(4);
    expect(researchBudgetFor("research").initialSearchCalls).toBe(5);
    expect(researchBudgetFor("meme").initialSearchCalls).toBe(5);
    expect(researchBudgetFor("research").progressSearchBonus).toBe(1);
    expect(researchBudgetFor("direct").progressSearchBonus).toBe(1);
    expect(
      researchBudgetFor("direct").initialSearchCalls,
    ).toBeLessThanOrEqual(researchBudgetFor("direct").maxSearchCalls);
  });

  it("allows six blocked queries for research questions", () => {
    expect(researchBudgetFor("meme").maxBlockedCalls).toBe(6);
    expect(researchBudgetFor("research").maxBlockedCalls).toBe(6);
    expect(researchBudgetFor("direct").maxBlockedCalls).toBe(4);
    expect(researchBudgetFor("fresh").maxBlockedCalls).toBe(4);
    expect(researchBudgetFor("resource").maxBlockedCalls).toBe(4);
  });

  it("gives count questions ten search attempts without lowering blocked limits", () => {
    expect(
      researchBudgetFor("direct", { countQuestion: true }),
    ).toEqual({
      initialSearchCalls: 5,
      maxSearchCalls: 10,
      progressSearchBonus: 1,
      maxBlockedCalls: 4,
      maxConsecutiveNoProgress: 5,
      maxCandidateUrls: 160,
    });
    expect(
      researchBudgetFor("research", { countQuestion: true }),
    ).toEqual({
      initialSearchCalls: 5,
      maxSearchCalls: 10,
      progressSearchBonus: 1,
      maxBlockedCalls: 6,
      maxConsecutiveNoProgress: 5,
      maxCandidateUrls: 160,
    });
  });

  it("raises the candidate URL cap for deeper research", () => {
    expect(researchBudgetFor("direct").maxCandidateUrls).toBe(80);
    expect(researchBudgetFor("fresh").maxCandidateUrls).toBe(80);
    expect(researchBudgetFor("research").maxCandidateUrls).toBe(160);
    expect(researchBudgetFor("meme").maxCandidateUrls).toBe(160);
  });

  it("keeps the no-progress limit for non-count questions", () => {
    expect(researchBudgetFor("meme").maxConsecutiveNoProgress).toBe(2);
    expect(researchBudgetFor("research").maxConsecutiveNoProgress).toBe(2);
    expect(researchBudgetFor("direct").maxConsecutiveNoProgress).toBe(2);
    expect(researchBudgetFor("fresh").maxConsecutiveNoProgress).toBe(2);
    expect(researchBudgetFor("resource").maxConsecutiveNoProgress).toBe(2);
  });

  it("gives dated questions room for snapshot and archive query variants", () => {
    expect(
      researchBudgetFor("direct", { datedQuestion: true }),
    ).toEqual({
      initialSearchCalls: 5,
      maxSearchCalls: 10,
      progressSearchBonus: 1,
      maxBlockedCalls: 4,
      maxConsecutiveNoProgress: 4,
      maxCandidateUrls: 160,
    });
    expect(
      researchBudgetFor("research", { datedQuestion: true }),
    ).toMatchObject({
      initialSearchCalls: 5,
      maxSearchCalls: 10,
      maxBlockedCalls: 6,
      maxConsecutiveNoProgress: 4,
      maxCandidateUrls: 160,
    });
  });
});
