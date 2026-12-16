# 多 Web Search Backend 与自适应优先级设计

## 当前实现状态

已实现：

- Search Provider：DeepSeek、Serper、Tavily、Firecrawl、DuckDuckGo、360。
- Fetch Provider：DeepSeek、Tavily、Firecrawl、Jina Reader、Direct Fetch。
- `webSearch.provider` 支持 `deepseek | serper | tavily | firecrawl | duckduckgo | 360 | auto`。
- `webFetch.provider` 支持 `deepseek | tavily | firecrawl | jina | direct | auto`。
- 固定 Provider 可配置 `fallbackProviders`，使用 `OrderedSearchProvider` / `OrderedFetchProvider` 按顺序回退：
  - 跳过缺少 API Key 的 Provider；DuckDuckGo、360、Jina、Direct 无需 Key。
  - 按 Provider 能力适配搜索过滤条件，无法支持的字段会丢弃并标记 `degraded`/`droppedFilters`，降级请求排在正常请求之后。
  - 顺序搜索在空结果或一般错误时继续下一 Provider；`400` 通常不 failover，但 `provider_query_rejected` 会 failover。
  - 顺序抓取遇到 `400/404/410` 不 failover；`empty_content` 会 failover；其他错误继续尝试下一后端。
- `auto` 是进程内自适应路由：
  - 搜索只把已配置 Key 的 DeepSeek、Serper、Tavily 放入候选。
  - 抓取只把已配置 Key 的 DeepSeek、Tavily 放入候选。
  - 搜索按结果数量、字段完整度、排序分数和域名多样性计算质量分（阈值 0.35），用 EWMA 维护质量、成功率和延迟状态，保留 12% 探索，最多尝试两个 Provider。
  - 抓取按配置顺序尝试最多两个 Provider，并应用正文质量判断。
- 顺序回退路由使用 `ProviderFailoverState` 维护健康状态：
  - `401` 使 Provider 标记为不可用。
  - `403/408/429/5xx` 和可重试网络错误进入冷却；`429` 冷却时间指数增长，最长 5 分钟。
  - `4xx`（除 403/408/429）、`empty_content` 和单请求非重试失败不会冷却整个 Provider。
- Fetch 正文质量检查：验证码、人机校验、访问受限、Cookie/登录/付费墙提示或有效正文少于 80 字符视为低质量；低质量结果继续尝试下一后端，全部低质量时返回最佳低质量页面。
- 本地诊断事件记录每次尝试的 Provider、序号、是否 fallback、结果、耗时、降级/丢弃过滤条件、质量原因、最终选择、缓存命中和错误摘要，敏感信息脱敏，不发送给模型。
- 全部失败时返回结构化失败，允许 Agent 换 URL 或使用摘要。

尚未实现：

- 跨进程持久化路由状态。
- 搜索 intent bucket 与基于 `web-fetch` / citation 的强命中追踪。
- 相似 query 纠正检测和最终回答 citation 匹配。
- Lesson Memory 对路由的长期影响。
- 文档中早期示例的 `webSearch.routing`、`webSearch.providers` 细粒度配置；当前实际配置字段只有 `provider`、`fallbackProviders`、`defaultLimit`、`maxLimit`、`maxChars` 等。

因此当前 `auto` 是进程内、保守的基础自适应版本；固定顺序的 `fallbackProviders` 与 `auto` 是两种不同模式：`auto` 不能同时配置 `fallbackProviders`。

### 当前配置示例

```json
{
  "webSearch": {
    "enabled": true,
    "provider": "serper",
    "fallbackProviders": ["tavily", "firecrawl", "duckduckgo", "360"],
    "defaultLimit": 5,
    "maxLimit": 10
  },
  "webFetch": {
    "enabled": true,
    "provider": "tavily",
    "fallbackProviders": ["firecrawl", "jina", "direct"],
    "maxChars": 12000
  }
}
```

> 说明：以下第 2 节起保留早期设计推演和更完整的理想路由方案，用于说明设计背景；其中接口、配置字段、分数公式和“尚未实现”描述以本节的当前实现状态为准。

## 1. 目标

## 当前实现状态

已实现：

- DeepSeek、Serper、Tavily Search Provider。
- `webSearch.provider = deepseek | serper | tavily | auto`。
- 自动 Provider 能力预过滤。
- 基于结果数量、字段完整度、排序分数和域名多样性的基础质量分。
- EWMA 质量、成功率和延迟状态。
- 12% 加权探索。
- 首选结果为空或质量过低时串行回退第二个 Provider。
- Tavily Extract Fetch Provider。
- `webFetch.provider = auto` 的 DeepSeek → Tavily 串行回退。
- Fetch 全部失败时返回结构化失败，允许 Agent 换 URL 或使用摘要。

尚未实现：

- 跨进程持久化路由状态。
- `web-fetch` 消费搜索结果的强命中追踪。
- 最终回答 citation 匹配。
- 相似 query 纠正检测。
- Lesson Memory 对路由的长期影响。

因此当前 `auto` 是保守的基础版本，不是完整的多轮精准度学习系统。

在现有 DeepSeek `web-search` 基础上增加：

- Serper
- Tavily

上层 `web-search` Agent Tool 保持不变。Agent 不需要知道当前使用哪个搜索服务。

系统需要根据以下信号动态调整 Backend 优先级：

- 搜索结果质量
- 首次检索命中率
- 短时间内的工具链精准度
- 搜索结果是否被后续 `web-fetch` 使用
- 是否很快发起相似搜索进行纠正
- 请求延迟
- 失败和限流
- 成本特征

目标不是简单地“谁先配置谁优先”，而是形成一个可观测、可回退、不会长期锁死在单一 Backend 的路由器。

## 2. 参考接口

### Serper

- Dashboard：https://serper.dev/dashboard
- 当前适配目标：

```text
POST https://google.serper.dev/search
X-API-KEY: <SERPER_API_KEY>
```

典型请求字段：

```json
{
  "q": "query",
  "gl": "cn",
  "hl": "zh-cn",
  "num": 10
}
```

主要结果来自 `organic`，适配器需要映射：

```text
title    -> SearchHit.title
link     -> SearchHit.url
snippet  -> SearchHit.snippet
position -> rankScore
```

Serper 还可能返回 `answerBox`、`knowledgeGraph`、`topStories`、`peopleAlsoAsk` 等增强结果。首版只消费 `organic`，增强块作为候选质量信号保留，不直接改变统一结果结构。

实现前需使用正式 API Key 在官方 Playground 再次确认当前字段和支持的地区参数。

### Tavily

官方 Search API：

```text
POST https://api.tavily.com/search
Authorization: Bearer <TAVILY_API_KEY>
```

核心请求字段：

```json
{
  "query": "query",
  "search_depth": "advanced",
  "chunks_per_source": 3,
  "max_results": 10,
  "topic": "general",
  "include_raw_content": "markdown",
  "include_domains": [],
  "exclude_domains": [],
  "start_date": null,
  "end_date": null
}
```

Tavily 支持：

- `search_depth`: `advanced / basic / fast / ultra-fast`
- `topic`: `general / news / finance`
- `max_results`: 0–20
- 发布时间过滤
- 域名过滤
- `include_answer`
- `include_raw_content`
- 图片结果
- `auto_parameters`

响应映射：

```text
title          -> SearchHit.title
url            -> SearchHit.url
content        -> SearchHit.summary
raw_content    -> SearchHit.content
score          -> SearchHit.rankScore
published_date -> SearchHit.publishedAt
```

`response_time`、`usage.credits` 和 `request_id` 作为路由指标保存，不放入模型上下文。

## 3. 目录设计

```text
src/plugins/web/search/
├── types.ts
├── registry.ts
├── routing/
│   ├── types.ts
│   ├── metrics.ts
│   ├── scoring.ts
│   ├── adaptive-router.ts
│   ├── session-tracker.ts
│   ├── state-store.ts
│   └── index.ts
├── providers/
│   ├── deepseek/
│   ├── serper/
│   │   ├── types.ts
│   │   ├── config.ts
│   │   ├── client.ts
│   │   ├── mapper.ts
│   │   ├── adapter.ts
│   │   ├── index.ts
│   │   └── README.md
│   └── tavily/
│       ├── types.ts
│       ├── config.ts
│       ├── client.ts
│       ├── mapper.ts
│       ├── adapter.ts
│       ├── index.ts
│       └── README.md
└── tools/
    └── web-search.ts
```

## 4. Provider 契约

现有 `SearchProvider` 保持不变，并扩展可选执行元数据：

```ts
interface SearchProvider {
  readonly id: string;
  readonly label: string;
  readonly capabilities: SearchCapabilities;
  search(
    request: SearchRequest,
    signal?: AbortSignal,
  ): Promise<SearchResponse>;
}
```

`SearchResponse` 增加可选遥测信息：

```ts
interface SearchExecutionMeta {
  readonly providerId: string;
  readonly latencyMs: number;
  readonly requestId?: string;
  readonly credits?: number;
  readonly rawScoreScale?: "0-1" | "0-3" | "position";
}

interface SearchResponse {
  readonly providerId: string;
  readonly query: string;
  readonly results: readonly SearchHit[];
  readonly billable: boolean;
  readonly meta?: SearchExecutionMeta;
}
```

这些元数据只供路由器和 TUI 状态使用，不直接交给 LLM。

## 5. 能力声明

```ts
interface SearchCapabilities {
  readonly searchTypes: readonly SearchType[];
  readonly supportsContent: boolean;
  readonly supportsDateFilter: boolean;
  readonly supportsSiteFilter: boolean;
  readonly supportsLanguageFilter: boolean;
  readonly minLimit: number;
  readonly maxLimit: number;
  readonly supportsNews: boolean;
  readonly supportsRawContent: boolean;
}
```

| 能力 | DeepSeek | Serper | Tavily |
| --- | --- | --- | --- |
| Web Search | 是 | 是 | 是 |
| News 信号 | 通过 query | `topStories` 等 | `topic=news` |
| 正文 | `need_content` | 通常无 | `include_raw_content` |
| 日期过滤 | query 操作符 | query/API 参数 | 原生日期字段 |
| 站点过滤 | query 操作符 | query 操作符 | 原生字段 |
| 结果评分 | `rerank_score` | position | relevance `score` |
| 典型上限 | 50 | 由接口限制决定 | 20 |

## 6. 路由状态

### 全局 Provider 状态

```ts
interface ProviderRoutingState {
  readonly providerId: string;
  readonly ewmaQuality: number;
  readonly ewmaPrecision: number;
  readonly ewmaLatencyScore: number;
  readonly successCount: number;
  readonly failureCount: number;
  readonly consecutiveFailures: number;
  readonly recentHits: number;
  readonly recentMisses: number;
  readonly lastUsedAt: string | null;
  readonly cooldownUntil: string | null;
}
```

### Query Intent 状态

同一 Provider 在不同查询类型上的表现可能差别很大，因此维护独立桶：

```text
general
realtime
news
weather
product
api-docs
academic
code
```

首版使用确定性规则分类：

- 包含天气、今天、明天、实时：`weather`
- 包含新闻、最新、事件：`news`
- 包含 API、文档、SDK：`api-docs`
- 包含论文、研究：`academic`
- 其余：`general`

后续可替换为小型分类器，不需要改变路由器接口。

## 7. 质量评分

每次搜索返回后计算 0–1 的 `qualityScore`。

建议指标：

```text
resultCountScore       0.15
nonEmptyFieldScore     0.15
rankScoreNormalized    0.20
domainDiversityScore   0.15
freshnessScore         0.15
authorityScore         0.10
lowDuplicateScore      0.10
```

处理不同 Provider 的评分尺度：

- DeepSeek `rerank_score`：0–3，归一化为 `/3`
- Tavily `score`：0–1
- Serper position：`1 / position` 或基于首屏位置做分段评分

没有原始评分时，使用字段完整度、域名多样性和 top-k 结果数量作为保守估计。

## 8. 工具调用精准度

只评价“返回了多少结果”不够。需要跟踪一次搜索结果是否真正推进了工具链。

### 强命中

在短时间窗口内，后续发生以下任一行为：

- `web-fetch` 使用本次搜索结果中的 URL。
- 最终答案引用了本次结果 URL。
- 模型不再发起相似搜索并直接完成回答。

### 弱命中

- 至少有一个结果被模型保留在上下文。
- 没有明显纠正搜索。
- 但没有明确引用或 fetch。

### 未命中

- 返回 0 条结果。
- 结果全部不合法或被来源范围过滤。
- 在短时间内再次发起相似搜索。
- 下一轮搜索与上一轮 query token 相似度较高。
- Provider 失败、超时或 429。

### 短时间命中检测

建议默认参数：

```text
followupWindowMs = 45000
querySimilarityThreshold = 0.7
shortHitBoostWindowMs = 60000
```

判定方式：

```text
web-search 完成
-> 记录 provider、query、result URLs、结束时间
-> 下一工具调用是 web-fetch 且 URL 在结果中：precision hit
-> 下一工具调用是相似 web-search：correction miss
-> 60 秒内没有相似纠正搜索并完成回答：weak hit
```

这能把“很快搜到可用来源”和“连续改写 query 仍找不到”区分开。

## 9. Provider 路由分数

不建议使用固定优先级数组。推荐：

```text
providerScore =
  configWeight
  + 0.28 * ewmaQuality
  + 0.24 * ewmaPrecision
  + 0.16 * successRate
  + 0.10 * latencyScore
  + 0.08 * costScore
  + shortTermBonus
  - failurePenalty
  - cooldownPenalty
```

`shortTermBonus` 使用时间衰减：

```text
shortTermBonus =
  recentHitWeight * exp(-ageMs / halfLifeMs)
```

建议：

```text
recentHitWeight = 0.20
halfLifeMs = 10 minutes
failurePenalty = consecutiveFailures * 0.12
```

分数必须限制在合理范围，避免单次命中永久抬高 Provider。

## 10. 探索机制

如果始终选择最高分 Provider，会形成自我强化，其他 Backend 永远得不到新样本。

建议：

- 10–15% 概率探索非最高分 Provider。
- 新 Provider 前 5 次请求使用探索额度。
- 低样本量时使用先验分数，不直接按 0 分淘汰。
- 同一搜索链默认保持粘性，避免每次工具调用换 Backend。

可用两种实现：

1. Weighted random：按分数权重抽样。
2. Thompson Sampling：适合后续成熟版本。

首版建议 Weighted random，测试时注入确定性 RNG。

## 11. 回退策略

默认单次请求只选一个 Provider，避免成本翻倍。

触发回退：

- Provider 不可用或 API Key 缺失
- `401 / 403`
- `429` 或超过超时
- 0 条有效结果
- `qualityScore < 0.35`
- 结果全部被域名范围过滤

回退规则：

```text
首选 Provider
-> 失败或质量过低
-> 从剩余可用 Provider 中选择最高分者
-> 每次工具调用最多尝试 2 个 Provider
```

后续可增加显式配置：

```json
{
  "strategy": "hedge-on-low-confidence",
  "maxProvidersPerCall": 2
}
```

但首版不建议默认并行请求，成本和限流不可控。

## 12. 结果合并与去重

如果发生回退：

1. URL 规范化后去重。
2. 内容哈希去重。
3. 保留更高 `rankScore`。
4. 同一 URL 的更多摘要和正文可以合并。
5. 最终数量不超过请求 `limit`。
6. 记录每个结果来自哪个 Provider。

路由层可以选择不合并而只返回首次达到质量阈值的结果。首版建议：

- 仅当首选质量低于阈值时才回退。
- 回退结果与首选结果合并后去重。

## 13. 冷却和失败处理

| 错误 | 处理 |
| --- | --- |
| `401/403` | Provider 标记 unavailable，直到配置或 Key 改变 |
| `429` | 冷却 30 秒，连续失败指数增长 |
| `5xx/超时` | 冷却 30 秒，后续 2 分钟、10 分钟 |
| `400` | 不长时间冷却 Provider，记录 query-specific miss |
| `0 结果` | 降低当前 intent 的分数，不永久禁用 |
| 用户主动取消 | 不计入 Provider 质量 |

## 14. 配置设计（早期方案，当前配置字段见文首“当前实现状态”）

`webSearch.provider` 保留为兼容字段：

```json
{
  "webSearch": {
    "enabled": true,
    "provider": "auto",
    "strategy": "adaptive",
    "defaultLimit": 10,
    "maxLimit": 50,
    "routing": {
      "explorationRate": 0.12,
      "minSamplesBeforeExploit": 5,
      "qualityThreshold": 0.35,
      "fallbackEnabled": true,
      "maxProvidersPerCall": 2,
      "followupWindowMs": 45000
    },
    "providers": {
      "deepseek": {
        "enabled": true,
        "priority": 1.0,
        "apiKeyEnv": "DEEPSEEK_SEARCH_API_KEY"
      },
      "serper": {
        "enabled": true,
        "priority": 1.0,
        "apiKeyEnv": "SERPER_API_KEY"
      },
      "tavily": {
        "enabled": true,
        "priority": 1.0,
        "apiKeyEnv": "TAVILY_API_KEY",
        "searchDepth": "advanced",
        "chunksPerSource": 3
      }
    }
  }
}
```

规则：

- `provider` 为具体名称时保持固定 Backend。
- `provider: "auto"` 时使用自适应路由。
- 没有 API Key 的 Provider 自动标记为 unavailable。
- API Key 只能来自环境变量或系统凭证，不写进配置。

## 15. 配置迁移

当前：

```json
{
  "webSearch": {
    "provider": "deepseek"
  }
}
```

迁移后仍然有效，表示固定 DeepSeek。

如果希望启用自适应：

```json
{
  "webSearch": {
    "provider": "auto"
  }
}
```

旧字段不需要删除。

## 16. 状态存储

第一阶段使用进程内状态：

```text
AdaptiveSearchRouter
  + InMemorySearchRoutingStore
```

跨进程持久化可以后续写入：

```text
~/.dsh/state/search-routing.json
```

持久化内容不能包含：

- API Key
- 完整网页正文
- 用户完整问题
- 未脱敏 URL 查询参数

只保存 Provider 分数、intent bucket、时间窗口和计数。

## 17. 可观测性

TUI 工具日志建议显示：

```text
● web-search · tavily · 412ms
  route: tavily(score=0.82) > serper(0.76) > deepseek(0.71)
  query: ...
  results: 8
  quality: 0.79
```

后续增加：

```bash
dsh search stats
dsh search stats --reset
```

## 18. 测试策略

### Provider 单测

- Serper 请求头、q/gl/hl/num 映射
- Serper organic 响应映射
- Tavily Bearer 鉴权
- Tavily 参数映射
- Tavily `score / raw_content / published_date` 映射
- 错误码和重试标记

### Router 单测

- 无历史时按配置权重选择
- 高质量命中提升 Provider
- 相似搜索纠正降低 Provider
- web-fetch 消费结果触发强命中
- 60 秒后命中权重衰减
- 429/5xx 冷却
- 401 禁用
- 探索率不会让 Provider 永久饥饿
- 低质量首选触发回退
- 回退结果去重

### 集成测试

- `provider: auto`
- 首选 Tavily 低质量，回退 Serper
- 首选 Serper 超时，回退 DeepSeek
- 域名范围过滤后首选结果为空，触发下一 Provider
- 最终 web-search Tool 对 Agent 返回统一结构

测试必须使用 mock fetch 和注入 RNG，不访问真实服务。

## 19. 实现顺序

1. 扩展 `SearchResponse.meta` 和 routing types。
2. 实现 Serper Provider。
3. 实现 Tavily Provider。
4. 实现质量指标计算器。
5. 实现进程内 routing store。
6. 实现 AdaptiveSearchRouter。
7. 在 web-search Tool 前接入 Router。
8. 通过 Agent Loop 工具事件记录后续 fetch/correction。
9. 更新 `.dsh` 配置和 `config show --sources`。
10. 增加可观测日志和测试。

## 20. 边界

- 首版不并行请求多个 Provider。
- 首版不使用机器学习训练模型。
- 首版不根据最终自然语言答案自动判定事实正确性。
- 路由只优化“结果是否有用”，不等于验证事实真伪。
- 外部网页内容仍然不可信。
- 不应因为某个 Backend 一次命中就永久提高其优先级。
