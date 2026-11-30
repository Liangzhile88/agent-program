import { describe, expect, it } from "vitest";

import {
  buildPlannerPrompt,
  createClaim,
  createEvidenceRecord,
  createResearchBrief,
  createResearchPlan,
  createResearchScope,
  createResearchTask,
  InMemorySessionStore,
  isSourceUrlAllowed,
  renderResearchMarkdown,
  sortTimeline,
  ToolRegistry,
} from "../../src/core/index.js";
import { userMessage } from "../../src/core/llm/message.js";

describe("research scope", () => {
  it("enforces allowed and blocked domains", () => {
    const scope = createResearchScope({
      allowedDomains: ["example.com"],
      blockedDomains: ["blocked.example.com"],
    });

    expect(isSourceUrlAllowed(scope, "https://news.example.com/a")).toBe(true);
    expect(
      isSourceUrlAllowed(scope, "https://blocked.example.com/a"),
    ).toBe(false);
    expect(isSourceUrlAllowed(scope, "https://other.test/a")).toBe(false);
    expect(buildPlannerPrompt(scope)).toContain("example.com");
  });
});

describe("research session", () => {
  it("stores messages and execution status", () => {
    const store = new InMemorySessionStore();
    const session = store.create("research-1", createResearchScope());
    const updated = store.append(
      session.id,
      userMessage("整理公开证据"),
    );

    expect(updated.messages).toHaveLength(1);
    expect(store.setStatus(session.id, "collecting").status).toBe(
      "collecting",
    );
  });
});

describe("research planning", () => {
  it("creates a brief and an executable plan", () => {
    const brief = createResearchBrief({
      id: "brief-1",
      question: "说明事件的来源和发展过程",
    });
    const task = createResearchTask({
      id: "task-1",
      type: "search",
      description: "搜索公开来源",
    });
    const plan = createResearchPlan(brief.id, [task]);

    expect(brief.deliverables).toContain("evidence_table");
    expect(plan.tasks[0]?.status).toBe("pending");
  });
});

describe("evidence and report", () => {
  it("renders claims with evidence references", () => {
    const evidence = createEvidenceRecord({
      id: "e1",
      sourceId: "s1",
      quote: "官方公告原文",
      locator: "paragraph 1",
      kind: "direct",
      confidence: 0.9,
    });
    const claim = createClaim({
      id: "c1",
      text: "公告确认了发布时间",
      classification: "fact",
      confidence: 0.9,
      evidenceIds: [evidence.id],
    });
    const markdown = renderResearchMarkdown({
      title: "事件报告",
      question: "事件何时发生？",
      summary: "基于公开来源整理。",
      claims: [claim],
      events: sortTimeline([
        {
          id: "later",
          occurredAt: "2026-02-01",
          title: "后续",
          description: "后续事件",
          sourceIds: ["s1"],
          confidence: 0.8,
        },
        {
          id: "first",
          occurredAt: "2026-01-01",
          title: "起始",
          description: "初始事件",
          sourceIds: ["s1"],
          confidence: 0.9,
        },
      ]),
      sources: [
        {
          id: "s1",
          url: "https://example.com/source",
          title: "官方公告",
          retrievedAt: "2026-01-02T00:00:00.000Z",
          publishedAt: "2026-01-01",
          contentHash: "hash",
          text: "公告原文",
        },
      ],
    });

    expect(markdown).toContain("evidence=e1");
    expect(markdown.indexOf("起始")).toBeLessThan(
      markdown.indexOf("后续"),
    );
  });
});

describe("tool registry", () => {
  it("rejects duplicate tool names", () => {
    const registry = new ToolRegistry();
    const tool = {
      name: "search",
      description: "搜索公开信息",
      category: "search" as const,
      inputSchema: { type: "object" },
      execute: async () => ({ ok: true }),
    };
    registry.register(tool);

    expect(() => registry.register(tool)).toThrow("Tool 已注册");
  });
});
