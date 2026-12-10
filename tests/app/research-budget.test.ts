import { describe, expect, it } from "vitest";

import { researchBudgetFor } from "../../src/app/research-budget.js";

describe("researchBudgetFor", () => {
  it("gives every question type eight search attempts", () => {
    expect(researchBudgetFor("direct").maxSearchCalls).toBe(8);
    expect(researchBudgetFor("fresh").maxSearchCalls).toBe(8);
    expect(researchBudgetFor("meme").maxSearchCalls).toBe(8);
    expect(researchBudgetFor("research").maxSearchCalls).toBe(8);
    expect(researchBudgetFor("resource").maxSearchCalls).toBe(8);
  });

  it("allows four blocked queries before stopping", () => {
    expect(researchBudgetFor("direct").maxBlockedCalls).toBe(4);
    expect(researchBudgetFor("fresh").maxBlockedCalls).toBe(4);
    expect(researchBudgetFor("meme").maxBlockedCalls).toBe(4);
    expect(researchBudgetFor("research").maxBlockedCalls).toBe(4);
    expect(researchBudgetFor("resource").maxBlockedCalls).toBe(4);
  });
});