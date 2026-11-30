# Agent Loop

## 定位

Agent Loop 执行单 Agent 任务：调用模型、读取工具调用、执行工具、把工具结果写回消息，再次调用模型，直到得到最终答案或达到最大步数。

当前实现是非流式、顺序工具执行的通用循环，不访问外部模型，也不保存会话。

## 执行流程

```text
system prompt + user input
  -> provider.complete()
  -> 有 toolCalls?
     -> 是：执行工具、追加 tool 消息、继续
     -> 否：追加 assistant 消息并返回
```

默认最多执行 8 步，调用方可以通过 `maxSteps` 覆盖。

## 示例

```ts
import { runAgentLoop } from "../../src/core/agent-loop/index.js";

const result = await runAgentLoop({
  agent: researchAgent,
  provider: researchProvider,
  input: "整理这个事件的公开来源和时间线。",
});

console.log(result.output);
```

返回结果包含最终输出、完整消息历史和实际执行步数。`researchAgent` 来自 `agent` 注册表，`researchProvider` 实现 `LlmProvider`。

## 边界

- 工具按模型返回顺序串行执行。
- 未知工具、非法最大步数和超过最大步数会直接报错。
- 不包含并行工具、流式转发、自动重试和会话持久化。
- 重试属于 LLM 适配器职责，会话存储属于调用方职责。
