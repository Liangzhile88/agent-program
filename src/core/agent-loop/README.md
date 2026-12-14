# Agent Loop

## 定位

Agent Loop 执行单 Agent 任务：调用模型、校验并执行工具、把结果写回消息，再次调用模型，直到得到最终答案或达到配置预算。

当前实现是非流式、顺序工具执行的通用循环，不访问外部模型，也不保存会话。Agent 整体运行没有时间死线；单次模型和网络请求仍保留各自超时。

## 执行流程

```text
system prompt + user input
  -> provider.complete(request, signal)
  -> 有 toolCalls?
     -> 是：校验参数、执行工具、追加 tool 消息、继续
     -> 否：追加 assistant 消息并返回
```

默认最多执行 8 步。调用方还可以设置 `maxToolCalls` 和 `maxTokens`。

工具不存在、参数不合法或执行失败时，会生成结构化错误并写回模型，让模型有机会修正参数、换工具或降级回答。用户取消、预算耗尽和不可恢复错误仍会终止执行。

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
- 工具参数在执行前按 JSON Schema 子集校验。
- 工具输入或执行错误会被反馈给模型，不会立即终止整轮。
- 调用方可以通过 Tool Guard 拒绝查询漂移、重复调用和无进展检索。
- 达到工具、Token 软预算或无进展条件时，可以预留额度并强制生成最终回答；收尾要求先给最可能答案与不确定性说明，空输出会重试一次，仍为空则提取已有助手内容或证据摘录兜底。
- 调用方可以通过 `finalizationEvidence` 覆盖收尾时注入的工具证据，避免把全部工具消息塞进最终请求。
- 预算耗尽时抛出 `AgentLoopBudgetError`，错误对象包含截止时的消息历史。
- 默认没有整体运行时间限制；用户可随时通过 `AbortSignal` 取消。
- 不包含并行工具、流式转发和会话持久化。
- 主循环不自动重试模型请求，重试属于 LLM 适配器职责；仅收尾阶段的空输出会重试一次。
