# Session

## 当前实现

Session 用于在一次研究任务中保存消息、研究范围和执行状态。当前实现是进程内 `InMemorySessionStore`，不负责持久化、跨进程恢复或网络请求。

生命周期由调用它的研究任务负责。进程退出后 Session 自动释放。

## 最小公共接口

- `create(id, scope)`：创建研究 Session。
- `get(id)`：读取 Session。
- `append(id, message)`：追加一条 `LlmMessage`。
- `setStatus(id, status)`：更新 planning、collecting、analyzing、reporting 等状态。

Session 只保存顺序、范围与状态，不负责调用模型、处理重试、裁剪上下文或持久化。

## 使用示例

```ts
import { userMessage } from "../llm/message.js";
import { createResearchScope } from "../scope/index.js";
import { InMemorySessionStore } from "./index.js";

const store = new InMemorySessionStore();
store.create("research-1", createResearchScope());
const session = store.append(
  "research-1",
  userMessage("整理官方公告并给出证据来源"),
);
```

执行后，Session 中包含一条 `user` 消息、默认研究预算和 `idle` 状态。

## 依赖边界

```text
tools -> session -> scope + llm 消息类型
```

Session 不依赖具体来源、搜索实现或模型适配器。

## 防御性冗余审计

| 设计项 | 当前决定 | 原因 |
| --- | --- | --- |
| 内存消息列表与研究范围 | 保留 | 支持单次研究任务中的连续上下文 |
| 创建、读取、追加和状态更新 | 保留 | 最小且必要的状态操作 |
| JSON、数据库或对象存储 | 移除 | 当前没有持久化和恢复需求 |
| 文件锁、版本号、并发写入协调 | 移除 | 当前 Session 只存在于单个进程 |
| TTL、定时清理、后台回收 | 移除 | 进程退出后内存自然释放 |
| 上下文压缩、Token 统计 | 移除 | 应在组装 LLM 请求时按需处理 |
| 网络重试、断线重连 | 移除 | 已属于 `core/llm` 和适配器职责 |
| 鉴权、加密、脱敏 | 移除 | 当前不落盘、不跨进程传输 |
| 事件总线、订阅者、审计日志 | 移除 | 当前只有一个调用方直接读取消息 |
| Session 列表、删除、恢复接口 | 移除 | 当前没有 Session 管理需求 |
| 标题、标签、任意 metadata | 移除 | 对当前使用场景没有作用 |

## 后续扩展条件

只有在出现明确需求后，才按需增加对应能力：

- 需要跨命令恢复对话时，增加持久化接口。
- 多个进程同时操作同一 Session 时，增加并发控制。
- 会话数量增长到需要管理时，才增加列表、归档和删除。
- LLM 上下文超出限制时，在请求组装层增加裁剪或摘要。

当前版本不提前实现这些机制。
