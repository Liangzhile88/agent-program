# Web Tools

`src/plugins/web` 提供一组共享外部 web 访问能力的 Agent Tool，统一使用 `ResearchScope` 做域名范围检查，并把外部结果转换为 `SourceDocument`。

## 工具

| 工具 | 用途 | 当前实现 |
| --- | --- | --- |
| `web-search` | 根据查询返回候选来源和摘要 | DeepSeek、Serper、Tavily、Firecrawl、DuckDuckGo、360，以及 `auto` |
| `web-fetch` | 读取指定 URL 的网页正文 | DeepSeek、Tavily、Firecrawl、Jina Reader、Direct Fetch，以及 `auto` |
| `web-assets` | 从网页/GitHub 提取并验证图片链接，读取附件 | HTML 图片提取、GitHub Tree API、图片 MIME 验证、OCR/文本读取 |
| `web-image-search` | 根据关键词搜索图片 | Serper Images、Tavily Images |

`web-browser` 目前未实现。

## Provider 环境变量

- DeepSeek Search / Fetch：`DEEPSEEK_SEARCH_API_KEY`、`DEEPSEEK_FETCH_API_KEY`，也可回退到对应 URL/超时变量和通用 DeepSeek Key
- Serper：`SERPER_API_KEY`、`SERPER_BASE_URL`、`SERPER_TIMEOUT_MS`、`SERPER_GL`、`SERPER_HL`
- Tavily：`TAVILY_API_KEY`、`TAVILY_BASE_URL`、`TAVILY_TIMEOUT_MS`、`TAVILY_SEARCH_DEPTH`、`TAVILY_EXTRACT_DEPTH`、`TAVILY_FETCH_TIMEOUT_MS`
- Firecrawl：`FIRECRAWL_API_KEY`、`FIRECRAWL_BASE_URL`、`FIRECRAWL_TIMEOUT_MS`、`FIRECRAWL_FETCH_TIMEOUT_MS`
- DuckDuckGo：`DUCKDUCKGO_BASE_URL`、`DUCKDUCKGO_TIMEOUT_MS`（无需 Key）
- 360：`SO360_BASE_URL`、`SO360_TIMEOUT_MS`（无需 Key）
- Jina Reader：`JINA_API_KEY`（可选）、`JINA_BASE_URL`、`JINA_TIMEOUT_MS`
- Direct Fetch：`DIRECT_FETCH_TIMEOUT_MS`、`DIRECT_FETCH_MAX_BYTES`（无需 Key）

完整示例见根目录 [.env.example](../../../.env.example)。

## 路由与容错

- 配置 `provider` 为具体名称时使用固定 Provider；配置 `fallbackProviders` 后按数组顺序串行尝试，跳过缺少 Key 的 Provider。
- 顺序回退会按 Provider 能力适配请求：不支持的过滤条件会丢弃并标记 `degraded`，请求数量超过 Provider 上限时会被截断；被降级的请求排在未降级请求之后。
- 顺序搜索在空结果或一般错误时继续下一 Provider；`400` 通常不 failover，但 `provider_query_rejected` 会 failover；`401` 会让该 Provider 标记不可用；`403/408/429/5xx` 和可重试网络错误会使其进入冷却，`429` 冷却时间指数增长，单条 URL 的非重试请求失败不会冷却整个 Fetch Provider。
- `auto` 搜索只使用已配置 Key 的 DeepSeek/Serper/Tavily；`auto` 抓取只使用已配置 Key 的 DeepSeek/Tavily。自适应路由在进程内维护 EWMA 质量、成功率和延迟分数，探索率 12%，低质量或空结果时尝试第二个 Provider。
- Fetch 质量检查会识别验证码/人机验证/访问受限、登录/Cookie/付费墙提示和有效正文少于 80 字符的页面；低质量结果会继续尝试下一后端，全部失败时返回最佳低质量页面。
- 搜索/抓取工具支持 `ResearchScope` 域名过滤、URL 去重、错误结构化返回；`web-fetch` 额外支持正文缓存和偏移读取。

## 模型视图压缩

- `web-search` 最多保留 8 条结果，摘要约 320 字，字段包括 `sourceId/title/url/snippet/publishedAt/dateClues/rankScore/authority/hasContent`
- `web-fetch` 单次最多 12,000 字符，字段包括 `offset/nextOffset/cached/totalCharacters/truncated/dateClues/source`
- 图片搜索/提取最多保留 5 条结果

## 本地诊断

工具可接收 `onDiagnostic` 回调，当前会发出以下事件：

- `web-search-attempt`
- `web-fetch-attempt`
- `web-fetch-selected`
- `web-fetch-cache`

通过 `DSH_EVENT_LOG` 运行时，这些事件以 JSONL 追加写入本地文件；日志不进入模型上下文，错误文本和敏感字段会脱敏。

## 目录

```text
src/plugins/web/
├── search/    # SearchProvider 契约、注册表、路由和 Provider
├── fetch/     # FetchProvider 契约、注册表、路由、质量检查和 Provider
├── assets/    # web-assets 图片/附件工具
├── images/    # web-image-search 图片搜索工具
└── shared/    # 错误、HTTP、查询适配、来源转换、健康状态和诊断
```
