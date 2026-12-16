# dsh 终端聊天

## 交互模式

```bash
dsh
```

交互模式会保留当前进程内的对话历史，支持流式输出、`Ctrl+C` 中断和命令切换：

```text
/help
/status
/provider deepseek
/provider seed
/model deepseek-flash
/system 你是一个简洁的研究助手
/web-search
/clear
/quit
```

## Web 工具

项目配置或环境变量启用 web 工具后，会注册对应 Agent Tool：

- `web-search`：多 Provider 搜索，支持 `deepseek`、`serper`、`tavily`、`firecrawl`、`duckduckgo`、`360` 和 `auto`
- `web-fetch`：网页正文抓取，支持 `deepseek`、`tavily`、`firecrawl`、`jina`、`direct` 和 `auto`
- `web-assets`：网页/GitHub 图片链接提取、附件图片和文本附件读取；web-search 或 web-fetch 任一启用时加入
- `web-image-search`：Serper/Tavily 关键词图片搜索；仅在 web-search 启用且配置了 Serper 或 Tavily Key 时加入

当没有配置文件显式指定时，启用状态可根据环境变量推导：`DEEPSEEK_SEARCH_API_KEY` 或 `DEEPSEEK_API_KEY` 存在时会启用 `web-search`，`web-fetch` 默认跟随 `web-search` 启用。也可以用文件配置、环境变量或 CLI 显式控制：

```bash
dsh --web-search
dsh --no-web-search
dsh prompt --web-search "查询湛江明天的天气"

dsh --web-fetch
dsh --no-web-fetch
dsh prompt --web-fetch "读取 https://example.com/article 并总结"
```

搜索与抓取 Provider 的固定顺序和 fallback 由 `.dsh/config.json` 中的 `provider` 与 `fallbackProviders` 决定。`auto` 是自适应路由：搜索只使用已配置 Key 的 DeepSeek/Serper/Tavily，抓取只使用已配置 Key 的 DeepSeek/Tavily。抓取会检查正文质量，遇到验证码、登录/付费墙或过短正文时继续尝试下一后端。

`web-fetch` 工具正文默认最多返回 12,000 字符，模型可以通过 `maxChars` 调整，硬上限为 50,000；写入模型上下文时单次压缩到最多 12,000 字符并保留 `offset`/`nextOffset`。搜索结果写入模型上下文时最多 8 条、摘要约 320 字。

工具执行状态在交互模式输出到终端；`dsh prompt` 将工具进度写入 stderr，最终答案仍只写入 stdout。设置 `DSH_EVENT_LOG` 可把模型调用、工具摘要、Provider 尝试、降级、缓存、预算和收尾原因写入本地 JSONL，日志不发送给模型且会脱敏。

## 运行时策略与证据收尾

每次 `send()` 会按问题类型组装系统提示词：

- 运行时当前日期、时区和 UTC 偏移
- 通用一次性作答策略和回答格式要求
- 问题分类策略（直接回答、时效搜索、资源定位、研究分析、网络梗）
- 数量题、出处题、截止日期题和附件题专用策略
- 证据覆盖度提示（数量题、出处题和资源定位题不注入该提示）

检索阶段由 `research-guard` 记录查询锚点、重复、漂移、候选 URL、连续无进展和证据覆盖度；达到预算、无进展边界、候选 URL 上限或证据完成/覆盖充分条件后停止继续检索并生成阶段性最终回答。被拦截或失败的搜索不消耗已执行搜索次数。

最终收尾会从当前轮工具消息重建结构化来源，合并日期线索，按与题目截止日期的匹配程度排序并标注日期对齐状态。

## 单次执行

```bash
dsh prompt "用三句话解释事件溯源"
dsh prompt "整理官方公告" > report.md
dsh prompt --provider seed --model <模型或接入点> "概括这段内容"
```

单次模式先把回答完整缓冲到内存，再写入标准输出，适合脚本、管道和自动化任务。进度与错误写入标准错误，不会污染重定向文件。

## 配置文件

```bash
dsh --config /path/config.json
dsh prompt "整理官方公告" --config /path/config.json
```

项目配置位于：

```text
.dsh/config.json
```

优先级：

```text
CLI 参数
-> --config 文件
-> 项目 .dsh
-> 旧版 dsh.config.json
-> 环境变量
-> 用户 ~/.dsh
-> 默认值
```

配置检查命令：

```bash
npm run dsh -- config path
npm run dsh -- config validate
npm run dsh -- config show
npm run dsh -- config show --sources
```

开发期等价入口：

```bash
npm run dsh -- prompt "整理官方公告"
```

## 环境变量

```dotenv
CHAT_PROVIDER=deepseek
CHAT_SYSTEM_PROMPT=你是运行在终端中的研究助手。

DEEPSEEK_API_KEY=
DEEPSEEK_MODEL=deepseek-flash

DEEPSEEK_SEARCH_API_KEY=
SERPER_API_KEY=
TAVILY_API_KEY=
FIRECRAWL_API_KEY=
JINA_API_KEY=
DEEPSEEK_FETCH_API_KEY=

DOUBAO_API_KEY=
DOUBAO_MODEL=
```

其他可选项（Base URL、超时、DuckDuckGo/360/Direct Fetch 参数、`DSH_EVENT_LOG` 等）见项目根目录 [.env.example](../../.env.example)。

应用启动时会尝试读取项目根目录的 `.env`。API Key 建议只放在 `.env` 或系统凭证中。

默认系统提示词和版本号位于 `src/app/prompt.ts`。可通过 `--system`、`CHAT_SYSTEM_PROMPT` 或配置文件中的 `systemPrompt` 覆盖。

## 当前边界

- 启用 web 工具时，模型可以通过 Agent Loop 调用外部公开来源；网页内容属于不可信外部资料。
- 对话保存在内存中，退出后不会恢复；路由状态只在进程内维护。
- 研究 Brief、证据、时间线和报告数据模型已经存在，当前主链路已接入工具调用、检索保护和证据收尾；不提供跨进程任务队列或持久化 Session。
- 不主动绕过登录、付费墙或反爬验证；抓取质量检查只决定是否换用下一后端。
- TUI 不进入全屏 alternate screen，保留终端滚动历史。
