import type { AgentTool } from "./types.js";

export class ToolRegistry {
  readonly #tools = new Map<string, AgentTool>();

  register(tool: AgentTool): void {
    if (this.#tools.has(tool.name)) {
      throw new Error(`Tool 已注册：${tool.name}`);
    }

    this.#tools.set(tool.name, tool);
  }

  get(name: string): AgentTool {
    const tool = this.#tools.get(name);

    if (tool === undefined) {
      throw new Error(`未知 Tool：${name}`);
    }

    return tool;
  }

  list(): AgentTool[] {
    return [...this.#tools.values()];
  }
}
