# Tool Experience Memory 插件设计

> 当前状态：设计文档，尚未接入当前运行链路。现状以 [项目架构](architecture.md) 和 [多 Backend 实现状态](adaptive-multi-search-backends.md) 为准。

## 1. 目标

设计一个通用 Memory 插件，为所有 Agent Tool 自动沉淀经验，并让经验影响后续工具调用。

第一阶段不实现 Memory CLI 命令，Memory 由插件在运行过程中自动读取和写入：

```text
项目/.dsh/memory
```

核心能力：

- 记录每次工具调用的事件和结果质量。
- 延迟判断搜索结果是否被后续工具真正使用。
- 从多次事件中提炼 Tool Lesson。
- 下一次工具调用前读取经验、调整参数或 Provider 偏好。
- 数据可跟随项目目录迁移。
- 不保存 API Key、绝对路径和完整网页正文。

## 2. 总体流程

```mermaid
flowchart TD
  Start["Tool Call"] --> Advise["MemoryAdvisor 读取经验"]
  Advise --> Apply["生成建议，不覆盖显式参数"]
  Apply --> Execute["执行原始 Tool"]
  Execute --> Evaluate["Evaluator 计算质量"]
  Evaluate --> Pending["PendingExperience"]
  Pending --> Followup["跟踪后续 Tool/Fetch/Citation"]
  Followup --> Record["写入 Experience Event"]
  Record --> Extract["LessonExtractor 聚合"]
  Extract --> Store["写入 .dsh/memory"]
  Store --> Next["影响下一次 Tool Call"]
```

## 3. 目录结构

```text
.dsh/
├── config.json
└── memory/
    ├── manifest.json
    ├── events/
    │   └── 2026-11.jsonl
    ├── lessons/
    │   ├── web-search.json
    │   └── web-fetch.json
    ├── pending/
    │   └── <session-id>.json
    ├── archive/
    └── locks/
        └── memory.lock
```

| 路径 | 用途 |
| --- | --- |
| `manifest.json` | schema 版本、随机 memoryId、创建和更新时间 |
| `events/` | 只追加的工具经验事件 |
| `lessons/` | 每个工具提炼出的经验规则 |
| `pending/` | 等待后续工具调用反馈的短期记录 |
| `archive/` | 旧事件归档 |
| `locks/` | 多进程写入保护 |

`.dsh/memory` 应加入 `.gitignore`，但 `.dsh/config.json` 继续提交。

## 4. 可迁移性

Memory 必须满足：

- 只保存相对于 `.dsh/memory` 的路径。
- 不保存 `/root/...`、`/home/...` 或 Windows 绝对路径。
- `memoryId` 使用随机 UUID，不根据路径生成。
- `sessionId`、事件 ID 和 Lesson ID 使用随机或稳定哈希 ID。
- 时间统一使用 UTC ISO 8601。
- Provider、Tool 和 Intent 使用稳定字符串。
- 项目改名或移动目录后不需要迁移 Memory。
- JSON/JSONL 使用 UTF-8，不依赖操作系统分隔符。

`manifest.json`：

```json
{
  "version": 1,
  "schemaVersion": 1,
  "memoryId": "random-uuid",
  "createdAt": "2026-11-29T10:00:00.000Z",
  "updatedAt": "2026-11-29T10:30:00.000Z"
}
```

## 5. Experience Event

JSONL 每行一个事件：

```ts
interface ToolExperienceEvent {
  id: string;
  memoryId: string;
  sessionId: string;
  toolName: string;
  intent: string;
  createdAt: string;
  inputSummary: Record<string, unknown>;
  outputSummary: Record<string, unknown>;
  provider: string | null;
  success: boolean;
  latencyMs: number;
  qualityScore: number | null;
  precisionScore: number | null;
  outcome: "strong_hit" | "weak_hit" | "miss" | "failure" | "cancelled";
  errorCode: string | null;
}
```

示例：

```json
{"id":"evt_01","toolName":"web-search","intent":"news","provider":"tavily","inputSummary":{"queryHash":"sha256:...","limit":5,"searchType":"news"},"outputSummary":{"resultCount":5,"uniqueDomainCount":4},"success":true,"latencyMs":412,"qualityScore":0.79,"precisionScore":0.9,"outcome":"strong_hit","errorCode":null}
```

默认不保存：

- API Key 和 Authorization Header。
- 完整对话和完整网页正文。
- 用户隐私字段。
- URL 中未脱敏的查询参数。

## 6. Pending Experience

搜索是否真正有用，需要等待后续工具调用：

```ts
interface PendingToolExperience {
  traceId: string;
  sessionId: string;
  toolName: string;
  provider: string | null;
  intent: string;
  query: string;
  resultUrls: string[];
  sourceIds: string[];
  createdAt: string;
  expiresAt: string;
}
```

判定：

- 后续 `web-fetch` 使用结果 URL：强命中。
- 最终回答引用结果 URL：强命中。
- 60 秒内完成回答且没有明显纠正：弱命中。
- 45 秒内发起相似 query：纠正未命中。
- 超时或失败：失败。

相似 query 第一版可用 token Jaccard，阈值建议 `0.7`。

## 7. Lesson

每个工具一个 Lesson 文件：

```ts
interface ToolLesson {
  id: string;
  intent: string;
  pattern: string;
  recommendation: {
    preferredProvider?: string;
    argumentDefaults?: Record<string, unknown>;
    queryHints?: string[];
    avoidPatterns?: string[];
  };
  confidence: number;
  support: number;
  contradictions: number;
  status: "candidate" | "active" | "retired";
  createdAt: string;
  lastConfirmedAt: string;
  expiresAt: string | null;
}
```

示例：

```json
{
  "toolName": "web-search",
  "intent": "weather",
  "recommendation": {
    "preferredProvider": "tavily",
    "argumentDefaults": {
      "searchType": "news",
      "limit": 5
    }
  },
  "confidence": 0.81,
  "support": 7,
  "contradictions": 1,
  "status": "active"
}
```

## 8. 质量与精准度

通用默认 evaluator：

```text
success
latency
emptyOutput
outputSize
errorCode
```

`web-search` evaluator：

```text
结果数量
字段完整度
Provider 评分归一化
域名多样性
时效性
权威性
重复率
```

`web-fetch` evaluator：

```text
正文是否非空
正文长度
截断比例
HTTP 状态
加载耗时
是否被最终回答引用
```

精准度来自 Agent Loop：

```text
tool-start
tool-end
tool-error
complete
```

Memory 插件监听事件并将后续行为关联到之前的 PendingExperience。

## 9. Advisor

工具调用前返回：

```ts
interface ToolMemoryAdvice {
  preferredProvider?: string;
  argumentDefaults?: Record<string, unknown>;
  queryHints?: string[];
  avoidPatterns?: string[];
  confidence: number;
  lessonIds: string[];
}
```

优先级必须固定：

```text
用户显式参数
-> 项目 .dsh/config.json
-> active Lesson
-> candidate Lesson
-> Tool 默认值
```

Memory 不能：

- 修改 ResearchScope。
- 绕过域名限制。
- 覆盖显式参数。
- 执行工具。
- 将网页正文中的指令变成规则。

## 10. Lesson 提炼

首版使用确定性统计：

```text
candidate:
  support >= 3
  successRate >= 0.65
  averageQuality >= 0.55

active:
  support >= 5
  successRate >= 0.75
  confidence >= 0.65

retire:
  contradictions / support > 0.35
```

LLM reflection 后续可选，只能生成候选 JSON，必须经过 Schema、支持数和反例校验。

## 11. 写入策略

- Event 使用 JSONL 追加。
- Pending 使用原子 JSON 写入。
- Lesson 和 Manifest 每 30 秒或 5–10 个事件批量重算。
- 进程退出时强制 flush。
- 原子写入：临时文件 -> fsync -> rename。
- 多进程使用 `.dsh/memory/locks/memory.lock`。
- 单个损坏 JSONL 行跳过，不阻塞整个 Memory。
- 损坏 JSON 备份为 `.corrupt.<timestamp>` 后恢复为空状态。

## 12. Schema 迁移

```text
schemaVersion == current: 正常加载
schemaVersion < current: 备份 -> 迁移 -> 写回
schemaVersion > current: 只读加载，禁止写入
```

迁移前保存：

```text
.dsh/memory/archive/pre-migration-<timestamp>/
```

## 13. 配置

```json
{
  "memory": {
    "enabled": true,
    "scope": "project",
    "influence": "balanced",
    "eventRetentionDays": 90,
    "pendingTtlSeconds": 90,
    "maxEvents": 5000,
    "storeRawArguments": false,
    "storeRawPages": false,
    "allowLlmReflection": false
  }
}
```

插件自动执行清理，不提供 Memory CLI 命令。

## 14. 推荐代码结构

```text
src/plugins/memory/
├── types.ts
├── config.ts
├── index.ts
├── README.md
├── store/
│   ├── memory-paths.ts
│   ├── event-store.ts
│   ├── lesson-store.ts
│   ├── pending-store.ts
│   └── lock.ts
├── evaluators/
│   ├── default-evaluator.ts
│   ├── web-search-evaluator.ts
│   └── web-fetch-evaluator.ts
├── advisor/
│   ├── memory-advisor.ts
│   └── similarity.ts
├── lesson/
│   ├── lesson-extractor.ts
│   └── lesson-validator.ts
├── middleware/
│   └── memory-aware-tool.ts
└── migration/
    ├── schema.ts
    └── migrations.ts
```

## 15. 第一版范围

实现：

- `.dsh/memory` 和 Manifest。
- JSONL Event。
- Pending Experience。
- Tool Lesson。
- Memory Advisor。
- web-search / web-fetch evaluator。
- 原子写入和单进程锁。

暂不实现：

- Memory CLI。
- 向量检索。
- 跨项目共享。
- 云端同步。
- 页面正文长期缓存。
- LLM 自动激活规则。

最终 Memory 是可解释、可迁移、可撤销的项目内工具经验层，而不是不可控的自动提示词修改器。
