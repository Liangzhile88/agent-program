import { describe, expect, it } from "vitest";

import { AgentRegistry, type AgentDefinition } from "../../src/core/agent/index.js";

const agent: AgentDefinition = {
  id: "research-assistant",
  model: "example-model",
  systemPrompt: "只回答研究资料相关问题。",
  tools: [],
};

describe("AgentRegistry", () => {
  it("registers and retrieves an agent", () => {
    const registry = new AgentRegistry();
    registry.register(agent);

    expect(registry.get("research-assistant")).toBe(agent);
    expect(registry.list()).toEqual([agent]);
  });

  it("rejects duplicate agent ids", () => {
    const registry = new AgentRegistry();
    registry.register(agent);

    expect(() => registry.register(agent)).toThrow(
      "Agent 已注册：research-assistant",
    );
  });
});
