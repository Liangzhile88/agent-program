# Agent

## 定位

Agent 描述“谁在完成任务”，保存稳定配置：身份、模型、系统提示词和可调用工具。它不执行模型请求，也不维护循环状态；执行过程由 `core/agent-loop` 负责。

当前模块只提供类型和内存注册表，不读取配置文件，也不自动加载插件。

## 公共接口

- `AgentDefinition`：Agent 的稳定定义。
- `AgentTool`：工具名称、描述、输入结构和执行函数。
- `AgentRegistry`：注册、查找和列出 Agent。

## 示例

```ts
import {
  AgentRegistry,
  type AgentDefinition,
} from "../../src/core/agent/index.js";

const researchAgent: AgentDefinition = {
  id: "research-assistant",
  model: "example-model",
  systemPrompt: "只根据工具结果回答研究问题。",
  tools: [
    {
      name: "search-public-web",
      description: "搜索允许范围内的公开网页",
      category: "search",
      inputSchema: {
        type: "object",
        properties: { query: { type: "string" } },
      },
      execute: async ({ query }) => ({ query, results: [] }),
    },
  ],
};

const registry = new AgentRegistry();
registry.register(researchAgent);
```

注册后通过 `registry.get("research-assistant")` 取得 Agent，再交给 `runAgentLoop()` 执行。

## 边界

- 重复 Agent ID 会直接报错，避免静默覆盖。
- 当前不包含持久化、远程发现、配置热更新和权限控制。
- `agent` 不依赖 `agent-loop`，避免执行逻辑反向进入定义层。
