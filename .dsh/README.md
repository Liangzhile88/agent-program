# dsh 配置

`config.json` 是当前项目的运行配置，API Key 仍从项目 `.env` 或系统环境变量读取。

## Web 工具配置

`webSearch.provider` 支持：

```text
deepseek | serper | tavily | firecrawl | duckduckgo | 360 | auto
```

`webFetch.provider` 支持：

```text
deepseek | tavily | firecrawl | jina | direct | auto
```

固定 Provider 可配置 `fallbackProviders`，按数组顺序依次尝试（当前 `.dsh/config.json` 使用 `auto`，`bench/harness.config.json` 使用下面的固定顺序）：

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

- 缺少 API Key 的 fallback Provider 会被跳过；DuckDuckGo、360、Jina、Direct 不需要 Key。
- 顺序回退会按 Provider 能力适配或丢弃不支持的过滤条件，并在诊断事件中记录 `degraded` 和 `droppedFilters`。
- `webSearch.provider` / `webFetch.provider` 为 `auto` 时不能同时配置 `fallbackProviders`。
- 当前 `auto` 搜索只纳管已配置 Key 的 DeepSeek、Serper、Tavily；`auto` 抓取只纳管已配置 Key 的 DeepSeek、Tavily。它在进程内按质量、成功率、延迟评分并保留 12% 探索，必要时回退第二个 Provider。
- Fetch 会检查正文质量：验证码、人机校验、Cookie/登录/付费墙提示或有效正文少于 80 字符时视为低质量，继续尝试下一后端；全部低质量时返回最佳低质量结果。
- `bench/harness-dsh.mjs` 会拒绝 `deepseek`、`auto` 或包含 `deepseek` fallback 的 benchmark 配置，避免平台跑分消耗 DeepSeek Web 工具额度。

## 预算与上下文

`scope.maxTokens` 是整个 Agent Run 的 Token 预算；`scope.finalizationReserveTokens` 是为最终回答预留的额度，达到软预算后停止新增工具调用并使用已有资料收尾。

`scope.maxSources` 是最终回答阶段的软来源上限：达到后不会中断搜索，只限制放入收尾上下文的来源数量。
`scope.maxCandidateUrls` 是本轮累计候选 URL 的硬安全上限，默认 80；达到后停止继续搜索并进入收尾回答。

搜索次数按问题类型动态分配：

- 普通/时效/资源题：初始 4 次，最高 8 次。
- 网络梗/研究题：初始 5 次，最高 10 次。
- 数量题：初始 5 次，最高 10 次，连续无进展容忍度 5 次，候选 URL 上限 160。
- 带截止日期题：最高 10 次，连续无进展容忍度 4 次，候选 URL 上限 160。

有进展时每次增加 1 次可用搜索额度；被漂移/重复检测拦截或执行失败的搜索不消耗已执行搜索次数。

进入模型上下文前：

- `web-search` 最多保留 8 条结果，摘要约 320 字，保留 `sourceId/title/url/snippet/dateClues/rankScore/authority/hasContent`。
- `web-fetch` 单次最多 12,000 字符，保留 `offset/nextOffset/cached/totalCharacters/truncated/dateClues/source`。
- 图片结果最多保留 5 条。

## 日期、证据与停止条件

- 每次 `send()` 都会注入运行时当前日期、时区和 UTC 偏移。
- 题干中的截止日期会被提取，搜索/抓取结果会附带日期线索；最终收尾优先排序与截止日期匹配的来源，并显示“证据日期对齐”提示。
- 证据完成与证据覆盖度会在工具返回后检查实体、目标属性、时间/截止日期和来源交叉验证维度。覆盖充分时提前停止；部分覆盖且仍缺维度时允许在剩余额度内继续换查询；资源/链接定位题不通过覆盖度自动提前收尾。
- 连续无新 URL、候选 URL 达到硬上限、证据完成或覆盖充分时触发收尾回答。

## 本地事件日志

设置 `DSH_EVENT_LOG` 后，单次执行会把控制流事件以 JSONL 追加写入本地文件，包括模型调用、工具调用摘要、错误、预算耗尽、收尾原因和 Web Provider 尝试/选择/缓存事件。日志不会发送给模型，敏感信息会脱敏。

评测：

```bash
npm run eval:mock
npm run eval:live -- --limit 5
```

`eval:mock` 使用固定用例和 fixture 搜索，适合比较预算、停止原因与收尾行为；`eval:live` 使用真实 Provider，适合人工查看回答质量。

配置优先级：

```text
CLI 直接参数
-> --config 指定文件
-> 项目 .dsh/config.json
-> 旧版 dsh.config.json
-> 环境变量
-> 用户级 ~/.dsh/config.json
-> 内置默认值
```

检查配置：

```bash
npm run dsh -- config path
npm run dsh -- config validate
npm run dsh -- config show
npm run dsh -- config show --sources
```
