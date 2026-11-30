import type { AgentDefinition } from "./types.js";

export class AgentRegistry {
  readonly #agents = new Map<string, AgentDefinition>();

  register(agent: AgentDefinition): void {
    if (this.#agents.has(agent.id)) {
      throw new Error(`Agent 已注册：${agent.id}`);
    }

    this.#agents.set(agent.id, agent);
  }

  get(id: string): AgentDefinition {
    const agent = this.#agents.get(id);

    if (agent === undefined) {
      throw new Error(`未知 Agent：${id}`);
    }

    return agent;
  }

  list(): AgentDefinition[] {
    return [...this.#agents.values()];
  }
}
