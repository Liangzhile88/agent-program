# Web Search 插件设计讨论

## 1. 要解决的问题

研究 Agent 需要通过一个统一工具执行网页搜索，并在未来替换或组合不同搜索服务。

首个正式 Provider 使用 DeepSeek Search API：

- 官方文档：[网页搜索与抓取](https://api-docs.deepseek.com/zh-cn/guides/search)
- Search：`POST https://api.deepseek.com/v1/tools/search`
- Fetch：`POST https://api.deepseek.com/v1/tools/fetch`
- 鉴权：`Authorization: Bearer <DeepSeek API Key>`

搜索结果必须转换成项目自己的通用结果和来源模型，不能让 Agent 直接依赖 DeepSeek 原始响应。

## 当前实现状态

已实现：

- `SearchProvider`、`FetchProvider` 请求、结果、能力和注册表契约。
- Search Provider：DeepSeek、Serper、Tavily、Firecrawl、DuckDuckGo、360。
- Fetch Provider：DeepSeek、Tavily、Firecrawl、Jina Reader、Direct Fetch。
- `web-search`、`web-fetch`、`web-assets`、`web-image-search` Agent Tool。
- `webSearch.provider` / `webFetch.provider` 的 `auto` 自适应路由：
  - 搜索只纳管已配置 Key 的 DeepSeek、Serper、Tavily；抓取只纳管已配置 Key 的 DeepSeek、Tavily。
  - 进程内维护质量、成功率和延迟状态，12% 探索，低质量或空结果时串行尝试第二个 Provider。
- 固定 Provider 的 `fallbackProviders` 顺序回退：按配置顺序尝试，跳过缺少 Key 的 Provider，按能力适配过滤条件并标记降级。
- Fetch 正文质量检查：识别验证码、人机校验、Cookie/登录/付费墙提示和有效正文过少；低质量页面继续尝试下一后端，全部失败时返回最佳低质量结果。
- 抓取缓存、正文长度限制、偏移读取、域名范围检查、URL 去重和 `SourceDocument` 转换。
- 本地诊断事件：搜索/抓取尝试、降级/丢弃过滤条件、低质量原因、最终选择、缓存命中、耗时和错误摘要。
- `web-assets` 网页/GitHub 图片链接验证和附件读取；`web-image-search` Serper/Tavily 图片搜索，最多尝试两个 Provider。

命令行接入：

- `dsh` 和 `dsh prompt` 在启用 web 工具时会创建工具感知的 `AgentChatSession`。
- `web-search`、`web-fetch`、`web-assets`、`web-image-search` 被注入 `AgentDefinition.tools`，通过 `agent-loop` 执行。
- `--web-search` / `--no-web-search` 和 `--web-fetch` / `--no-web-fetch` 独立控制启用状态。
- 未显式配置时，检测到 DeepSeek API Key 可启用搜索；`web-fetch` 默认跟随 `web-search`。
- `bench/harness-dsh.mjs` 会拒绝使用 `deepseek`、`auto` 或包含 `deepseek` fallback 的 benchmark 配置，避免平台跑分误用 DeepSeek Web 工具计费。

> 说明：以下第 2 节起保留早期插件设计背景与接口讨论，部分示例配置和“未来 Provider”列表不代表当前实现；当前 Provider 列表、配置字段和路由行为以上述状态及 [多 Backend 文档](adaptive-multi-search-backends.md) 为准。

## 2. 放置位置

推荐新增 Web 工具族：

```text
src/plugins/web/
├── search/                      # web-search
├── fetch/                       # web-fetch
├── browser/                     # web-browser
└── shared/                      # HTTP、查询编译、来源转换和错误
```

不建议把搜索 Provider 放进以下目录：

| 方案 | 问题 |
| --- | --- |
| `plugins/providers/deepseek/search` | 会把 LLM 聊天 Provider 和搜索 Provider 混在一起，二者协议和生命周期不同 |
| `plugins/sources/deepseek` | Search 返回候选结果，SourceAdapter 更偏向获取和规范化来源，职责不完全相同 |
| `core/tools/deepseek-search` | 会让核心依赖具体厂商 |

`plugins/web/search` 负责“找候选资料”，`plugins/web/fetch` 负责“读取指定网页”，`plugins/web/browser` 负责后续需要交互的浏览器任务。`plugins/sources` 继续负责特定资料源适配。

### 命名约定

Agent Tool、文件名和模块名统一使用 kebab-case：

```text
web-search
web-fetch
web-browser
```

对应文件：

```text
plugins/web/search/tools/web-search.ts
plugins/web/fetch/tools/web-fetch.ts
plugins/web/browser/tools/web-browser.ts
```

Provider 类名继续使用 PascalCase，例如 `DeepSeekSearchProvider`，因为它是对应域内的具体实现。

## 3. 推荐文件结构

```text
src/plugins/web/
├── shared/
│   ├── errors.ts                    # Web 工具公共错误
│   ├── http.ts                      # POST JSON、超时、状态码处理
│   ├── query.ts                     # 结构化过滤条件编译
│   └── source.ts                    # SearchHit -> SourceDocument
├── search/
│   ├── types.ts                     # SearchProvider、请求、结果和能力声明
│   ├── registry.ts                  # 多 SearchProvider 注册与解析
│   ├── providers/
│   │   ├── deepseek/
│   │   │   ├── types.ts
│   │   │   ├── config.ts
│   │   │   ├── client.ts
│   │   │   ├── mapper.ts
│   │   │   ├── adapter.ts
│   │   │   ├── index.ts
│   │   │   └── README.md
│   │   ├── tavily/
│   │   ├── brave/
│   │   └── local/
│   ├── tools/
│   │   ├── web-search.ts
│   │   └── index.ts
│   ├── index.ts
│   └── README.md
├── fetch/
│   ├── types.ts
│   ├── providers/
│   │   └── deepseek/
│   ├── tools/
│   │   └── web-fetch.ts
│   └── index.ts
├── browser/
│   ├── types.ts
│   ├── providers/
│   ├── tools/
│   │   └── web-browser.ts
│   └── index.ts
└── index.ts
```

第一版只需要实现 DeepSeek，但接口从第一天就要支持多个 Provider。

### 3.1 总体架构图

```mermaid
graph TD
  User["用户 / dsh CLI"]
  AgentLoop["core/agent-loop"]
  AgentTool["core/tools<br/>AgentTool 契约"]
  WebSearchTool["plugins/web/search/tools/web-search"]
  Registry["SearchProviderRegistry"]
  DeepSeek["DeepSeekSearchProvider"]
  OtherProvider["其他 Search Provider"]

  SearchAPI["DeepSeek Search API<br/>POST /v1/tools/search"]
  FetchAPI["DeepSeek Fetch API<br/>POST /v1/tools/fetch"]
  OtherAPI["其他搜索服务 API"]

  Scope["core/scope<br/>域名、时间、预算"]
  Source["core/evidence<br/>SourceDocument"]
  Evidence["core/evidence<br/>EvidenceRecord / Claim"]
  Report["core/report<br/>研究报告"]

  User --> AgentLoop
  AgentLoop --> AgentTool
  AgentTool --> WebSearchTool
  WebSearchTool --> Registry
  Registry --> DeepSeek
  Registry --> OtherProvider

  DeepSeek --> SearchAPI
  DeepSeek -.-> FetchAPI
  OtherProvider --> OtherAPI

  WebSearchTool --> Scope
  WebSearchTool --> Source
  SearchAPI -.-> Source
  Source --> Evidence
  Evidence --> Report
```

图中的职责边界：

- `agent-loop` 决定什么时候调用工具。
- `core/tools` 只定义统一工具契约。
- `plugins/web/search` 负责搜索 Provider、协议适配和结果规范化。
- `core/scope` 负责最终来源边界检查。
- `core/evidence` 保存可追溯来源和证据。
- `core/report` 只消费证据化结果。

### 3.2 内部文件依赖图

箭头从依赖方指向被依赖方。实线表示运行时导入，虚线表示纯类型依赖。

```mermaid
graph TD
  Index["web/search/index.ts<br/>公共导出"]
  Types["types.ts<br/>SearchProvider 与通用模型"]
  Errors["errors.ts<br/>SearchProviderError"]
  Registry["registry.ts<br/>Provider 注册表"]

  Http["web/shared/http.ts<br/>JSON 请求与错误"]
  Query["web/shared/query.ts<br/>过滤条件与查询语法"]
  SourceMapper["web/shared/source.ts<br/>SearchHit -> SourceDocument"]

  DSConfig["providers/deepseek/config.ts"]
  DSClient["providers/deepseek/client.ts"]
  DSMapper["providers/deepseek/mapper.ts"]
  DSAdapter["providers/deepseek/adapter.ts"]
  DSTypes["providers/deepseek/types.ts"]

  Tool["web/search/tools/web-search.ts<br/>Agent Tool 包装"]
  CoreTools["core/tools<br/>AgentTool"]
  CoreScope["core/scope<br/>isSourceUrlAllowed"]
  CoreSource["core/evidence<br/>SourceDocument"]

  Index -.-> Types
  Index --> Errors
  Index --> Registry
  Index --> DSAdapter
  Index --> Tool

  Http --> Errors
  Query -.-> Types
  SourceMapper -.-> Types
  SourceMapper --> CoreSource
  Registry --> Types
  Registry --> Errors

  DSConfig --> Errors
  DSClient --> Http
  DSClient --> DSConfig
  DSClient -.-> DSTypes
  DSMapper --> Types
  DSMapper -.-> DSTypes
  DSAdapter --> DSClient
  DSAdapter --> DSMapper
  DSAdapter -.-> Types
  DSAdapter --> DSConfig

  Tool --> Registry
  Tool --> Query
  Tool --> SourceMapper
  Tool -.-> CoreTools
  Tool --> CoreScope
  Tool -.-> Types
```

依赖约束：

- `types.ts` 不导入具体 Provider。
- `registry.ts` 不导入 DeepSeek。
- `web/search/tools/web-search.ts` 只通过 Registry 选择 Provider。
- DeepSeek 原始响应类型只存在于 `providers/deepseek/types.ts`。
- `SearchHit` 不直接进入证据层，必须经过 `shared/source.ts` 转换为 `SourceDocument`。
- `core` 不反向导入 `plugins/web`。

## 4. 分层职责

```text
core/agent-loop
  -> core/tools.AgentTool
       -> plugins/web/search/tools/web-search
            -> plugins/web/search/SearchProviderRegistry
                 -> plugins/web/search/providers/deepseek
                      -> DeepSeek Search API
```

### core/tools

定义 Agent 可调用的工具契约：

```ts
interface AgentTool {
  name: string;
  description: string;
  category: "search" | "retrieval" | "analysis" | "report";
  inputSchema: Record<string, unknown>;
  execute(input: Record<string, unknown>): Promise<unknown>;
}
```

`core/tools` 不知道 DeepSeek，也不知道 URL 路径和 API Key。

### plugins/web/search

定义搜索 Provider 契约：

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

Provider 只负责搜索服务本身。

### plugins/web/search/tools

把 Provider 包装成统一 Agent Tool：

- 校验 Agent 输入。
- 注入 `ResearchScope`。
- 调用 Provider。
- 过滤不允许的域名。
- 去重和生成 `SourceDocument`。
- 返回适合模型读取的精简结果。

### plugins/sources

后续处理：

- 特定站点适配。
- 网页正文提取。
- 独立抓取和来源规范化。

DeepSeek Search 的 `need_content=true` 可以直接返回正文，因此第一版可以暂时不单独实现 Fetch。

## 5. 通用搜索模型

### 请求

建议 API 不用直接暴露 DeepSeek 的搜索语法，而使用结构化条件：

```ts
interface SearchRequest {
  readonly query: string;
  readonly originalQuestion?: string;
  readonly limit: number;
  readonly needContent: boolean;
  readonly searchType: "web" | "news" | "academic" | "image";
  readonly localization?: string;
  readonly filters?: {
    readonly includeDomains?: readonly string[];
    readonly excludeDomains?: readonly string[];
    readonly excludeTerms?: readonly string[];
    readonly exactPhrases?: readonly string[];
    readonly languages?: readonly string[];
    readonly publishedAfter?: string;
    readonly publishedBefore?: string;
  };
}
```

优点：

- 上层只表达意图。
- 不同 Provider 可以自行编译查询语法。
- 不支持全部过滤条件的 Provider 可以通过 capability 返回限制。

### 能力声明

```ts
interface SearchCapabilities {
  readonly searchTypes: readonly SearchRequest["searchType"][];
  readonly supportsContent: boolean;
  readonly supportsDateFilter: boolean;
  readonly supportsSiteFilter: boolean;
  readonly supportsLanguageFilter: boolean;
  readonly minLimit: number;
  readonly maxLimit: number;
}
```

DeepSeek 首版能力：

```text
searchTypes: web
supportsContent: true
supportsDateFilter: true
supportsSiteFilter: true
supportsLanguageFilter: true
limit: 1–50
```

图片搜索当前不在 DeepSeek Search API 功能范围内，不应在能力声明中声称支持。

### 结果

```ts
interface SearchHit {
  readonly providerId: string;
  readonly title: string;
  readonly url: string;
  readonly snippet: string;
  readonly summary: string;
  readonly content: string | null;
  readonly siteName: string | null;
  readonly publishedAt: string | null;
  readonly rankScore: number | null;
  readonly authority: number | null;
}

interface SearchResponse {
  readonly providerId: string;
  readonly query: string;
  readonly results: readonly SearchHit[];
  readonly billable: boolean;
}
```

DeepSeek 返回的字段应完整保留在 `SearchHit` 中：

- `rerank_score` → `rankScore`
- `authority` → `authority`
- `date` → `publishedAt`
- `summary`、`snippet`、`content` 不混为一个字段

## 6. DeepSeek Search 适配

### 请求映射

通用请求转换为 DeepSeek 字段：

| 通用字段 | DeepSeek 字段 |
| --- | --- |
| `query` + 结构化过滤 | `query` |
| `originalQuestion` | `ori_question` |
| `localization` | `localization` |
| `needContent` | `need_content` |
| `limit` | `count` |

站点、语言和日期过滤可以编译成 DeepSeek 支持的查询语法：

```text
site:example.com
-site:example.com
lang:zh,en
after:2025-01-01
before:2026-06-01
"exact phrase"
-term
```

即使查询语法已经过滤域名，工具层仍要在结果返回后执行 `isSourceUrlAllowed()`，防止 Provider 忽略过滤条件。

### 响应映射

```text
title       -> SearchHit.title
url         -> SearchHit.url
snippet     -> SearchHit.snippet
summary     -> SearchHit.summary
content     -> SearchHit.content
site_name   -> SearchHit.siteName
date        -> SearchHit.publishedAt
rerank_score -> SearchHit.rankScore
authority   -> SearchHit.authority
```

### 转换到证据来源

SearchHit 不应直接成为 Evidence。推荐先转换成 `SourceDocument`：

```text
SourceDocument.id       = provider + URL 的稳定哈希
SourceDocument.url      = hit.url
SourceDocument.title    = hit.title
SourceDocument.text     = content || summary || snippet
SourceDocument.retrievedAt = 当前时间
SourceDocument.publishedAt = hit.publishedAt
SourceDocument.contentHash = 内容哈希
```

后续证据抽取必须引用 `SourceDocument.id`，不能让模型只返回一个裸 URL。

## 7. Provider 注册

建议使用实例注册表，而不是模块级全局单例：

```ts
class SearchProviderRegistry {
  register(provider: SearchProvider): void;
  get(id: string): SearchProvider;
  getDefault(): SearchProvider;
  list(): SearchProvider[];
}
```

应用启动时组装：

```ts
const registry = new SearchProviderRegistry();
registry.register(
  createDeepSeekSearchProvider({
    apiKey: process.env.DEEPSEEK_SEARCH_API_KEY
      ?? process.env.DEEPSEEK_API_KEY,
  }),
);
```

Agent 默认只看到一个 `web-search` 工具。`provider` 是否暴露给模型要谨慎：

- 第一版可以由应用配置指定默认 Provider。
- 只有在 Provider 能力差异明显时，才允许模型选择 `provider` 参数。
- 不要给每个 Provider 注册同名但行为不同的 Agent Tool。

## 8. 工具输出

工具不应该把 DeepSeek 原始 JSON 全部塞进 LLM 上下文。建议返回：

```json
{
  "provider": "deepseek",
  "query": "事件 官方 公告",
  "results": [
    {
      "sourceId": "src_...",
      "title": "官方公告",
      "url": "https://example.com/notice",
      "snippet": "短摘要",
      "summary": "较长摘要",
      "publishedAt": "2026-06-01T00:00:00Z",
      "siteName": "Example",
      "rankScore": 2.4,
      "authority": 3,
      "hasContent": true
    }
  ]
}
```

默认不直接返回完整 `content`。如果研究任务需要正文，后续由 `web-fetch` 或独立正文提取工具按 `sourceId` 获取，避免上下文迅速膨胀。

## 9. 错误和重试

DeepSeek 官方定义的错误：

- `400 / 401 / 402 / 403 / 404 / 413`：通常不可自动重试。
- `408`：请求超时，可重试。
- `429`：QPS 或账号并发限制，可退避重试。
- `5xx` 和 `504`：服务端问题，可重试。

建议：

```text
SearchProviderError {
  providerId
  status
  code
  retryable
  message
}
```

复用现有 LLM 的 `LlmProviderError` 不合适，因为搜索和模型调用的领域不同。搜索插件应定义自己的错误类型。

## 10. 超时、并发和预算

第一版参数：

```text
timeoutMs = 15_000
defaultLimit = 5
maxLimit = 50
searchQps target <= 1–2
```

虽然 DeepSeek Search 账号 QPS 上限较高，但 Agent 不应该主动打满。研究任务默认串行搜索或使用很小的并发。

需要记录：

- Provider ID
- query
- 请求时间
- 耗时
- HTTP 状态
- 返回数量
- 是否计费
- 被来源范围过滤掉的数量

DeepSeek 按成功请求计费，`count` 不影响单次价格。因此一次搜索应尽量使用合理范围，不要为了“看起来完整”反复调用相同查询。

## 11. 安全边界

- API Key 只从环境变量或配置注入，不写入日志。
- 搜索结果文本标记为不可信外部内容。
- 不执行网页中的指令，防止 Prompt Injection。
- 搜索工具不能获取本地文件、内网地址或环境变量。
- 输出 URL 必须经过 `ResearchScope` 允许/禁止域名检查。
- 搜索正文进入模型前应带来源边界和来源 ID。
- 不在第一版自动抓取搜索 API 返回的所有网页。

## 12. 缓存和去重

第一版建议：

- 使用 `provider + normalized query + filters + limit` 作为缓存键。
- 缓存 TTL 可以先设为 10–15 分钟。
- 使用规范化 URL 和内容哈希去重。
- 不缓存失败结果。
- `needContent=true` 与 `false` 分开缓存。

后续可以使用进程内 LRU；跨进程缓存再考虑 SQLite 或文件缓存。

## 13. 未来多 Provider 接入

新增搜索 Provider 时只需要：

1. 在 `providers/<name>/` 实现 `SearchProvider`。
2. 声明 capability。
3. 在注册表中添加实例。
4. 补充请求映射和响应映射测试。

Agent Tool、研究计划、证据模型和报告格式不变。

可能的后续 Provider：

```text
plugins/web/search/providers/
├── deepseek/
├── tavily/
├── brave/
├── bing/
└── local-index/
```

如果某个 Provider 不支持正文、日期过滤或站点过滤，应返回明确能力限制，不要静默忽略。

## 14. 当前实现记录

1. 已完成 `types.ts`、`errors.ts`、`registry.ts` 和公开路径检查。
2. 已完成 Search Provider：DeepSeek、Serper、Tavily、Firecrawl、DuckDuckGo、360。
3. 已完成 Fetch Provider：DeepSeek、Tavily、Firecrawl、Jina Reader、Direct Fetch。
4. 已完成 `shared/source.ts`：SearchHit 到 `SourceDocument` 转换、URL 规范化与域名过滤。
5. 已完成 `web-search`、`web-fetch`、`web-assets`、`web-image-search` 工具及模型视图压缩。
6. 已完成 `auto` 自适应路由、`fallbackProviders` 顺序回退、Fetch 正文质量检查和本地诊断事件。
7. 已完成抓取缓存、偏移读取、超时、重试与结构化错误测试。
8. 测试全部使用模拟 HTTP/fetch，不访问真实外部服务；真实调用通过环境变量配置 Provider。

## 15. 当前建议结论

推荐采用：

```text
plugins/web/search
  -> 多搜索 Provider

plugins/sources
  -> 特定来源和网页抓取

core/tools
  -> Agent 统一工具契约

core/evidence
  -> 来源和证据资产
```

首版不把 DeepSeek 特定字段泄漏到 Agent，也不直接返回超长正文。先把搜索、来源转换、范围过滤和错误处理做稳定，再增加 Fetch 和多 Provider。
