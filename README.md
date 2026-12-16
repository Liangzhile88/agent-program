# dsh Research Agent

一个使用 Node.js + TypeScript 构建的终端研究 Agent，面向深度网络信息采集、证据整理、事件溯源和报告生成。

## 环境要求

- Node.js >= 22.12
- npm >= 10

## 开始使用

```bash
npm install
npm run build
npm link
```

安装后使用：

```bash
dsh
dsh prompt "任务内容"
dsh prompt "整理官方公告" > report.md
dsh --config /path/config.json
dsh --help
```

开发期等价入口：

```bash
npm run dsh -- prompt "任务内容"
```

## 已实现能力

- `dsh` 多轮终端聊天、`dsh prompt` 单次执行
- DeepSeek 与豆包 Seed 文本模型
- 流式输出、超时和可重试错误；可取消的非流式 Agent 模型调用与 Token usage 上报
- 工具参数 Schema 校验、失败自恢复和工具调用预算
- 一次性作答策略：不主动追问澄清，歧义问题在一次回答中列出假设和可能解释
- 回答优先使用短段落和列表，不显示 Markdown 表格
- Agent 运行不设总时间上限，单次网络请求仍保留超时
- 进程内 Session、研究范围和运行预算
- 研究 Brief、任务计划、通用工具注册、证据/结论/时间线模型和 Markdown 报告模型

### Web 工具与多后端路由

- `web-search`：支持 `deepseek`、`serper`、`tavily`、`firecrawl`、`duckduckgo`、`360` Provider，以及 `auto`
- `web-fetch`：支持 `deepseek`、`tavily`、`firecrawl`、`jina`、`direct` Provider，以及 `auto`
- 固定 Provider 可配置 `fallbackProviders`，按配置顺序依次尝试；自动跳过缺少 API Key 的 Provider，不满足过滤条件的字段会降级或丢弃并在诊断事件中记录
- `auto` 是会话内自适应路由：搜索只使用已配置 Key 的 DeepSeek/Serper/Tavily，抓取只使用已配置 Key 的 DeepSeek/Tavily；基于质量分、成功率、延迟和 12% 探索选择，必要时串行回退第二个 Provider
- Fetch 正文质量检查：验证码、人机校验、Cookie/登录/付费墙提示或有效正文过短时继续尝试下一后端；如果所有后端都只返回低质量页面，返回其中最佳结果
- 抓取缓存、分页读取（`offset` / `nextOffset`）、正文截断和可取消请求
- `web-assets` 网页与 GitHub 图片链接提取、附件图片和文本附件读取
- `web-image-search` Serper/Tavily 关键词图片搜索
- 搜索模型视图压缩：每次最多向模型提供 8 条结果、摘要约 320 字，并保留 `dateClues`、`authority`、`hasContent` 等字段
- 抓取正文默认最多返回 12,000 字符，模型可通过 `maxChars` 调整，硬上限为 50,000 字符；写入模型上下文时单次最多 12,000 字符并保留偏移信息
- 图片结果写入模型上下文时最多保留 5 条
- 本地诊断事件：每次 Provider 尝试、最终选择、降级/丢弃过滤条件、低质量原因、缓存命中、耗时、预算和收尾事件可通过 `DSH_EVENT_LOG` 写入本地 JSONL，敏感信息会脱敏，不发送给模型

### 检索保护、证据与日期

- 原始实体锚定、查询漂移拦截、重复查询检测和无进展停止；被拦截或执行失败的搜索不消耗已执行搜索次数
- 按问题类型动态分配搜索预算：普通/时效/资源题初始 4 次、最高 8 次；梗/研究题初始 5 次、最高 10 次；数量题和带截止日期题最高 10 次，并放宽无进展与候选 URL 上限
- 收尾来源软上限（默认 20）与候选 URL 硬安全上限（默认 80；深度研究、数量题、日期题可到 160）分离
- 最终回答 Token 预留；达到软预算、候选上限、无新进展或证据完成条件后触发最终收尾
- 运行时当前日期在每次 `send()` 时动态注入系统提示词；日期不可用时明确禁止把实时值当作截止日历史值
- 截止日期提取与证据日期对齐：从搜索结果和抓取正文提取、规范化日期线索；最终收尾按截止日期匹配优先排序来源并显示日期对齐状态
- 问题策略路由：稳定知识、时效信息、资源定位、研究分析、网络梗、数量题、出处题、截止日期题和附件题
- 证据完成与证据覆盖度驱动的停止条件：动态提取实体、目标属性、时间/截止日期和来源交叉验证维度；覆盖充分时提前停止，部分覆盖且仍缺关键维度时在剩余预算内换关键词、角度或来源继续检索；资源/链接定位题不通过覆盖度自动提前收尾
- 数量题要求抓取核心证据，出处题和交叉核验题要求独立来源；检索覆盖不等于事实正确，最终答案仍需结合证据和不确定性作答

### 本地基准协议与成本隔离

- `bench/harness-dsh.mjs` 实现平台调用协议：`<program> --baseurl <模型地址> --key <临时凭据> prompt "<完整提示词>"`，stdout 输出 `<hb_result>{...}</hb_result>`
- `bench/harness-dsh.mjs` 会拒绝 `webSearch`/`webFetch` 的 provider 为 `deepseek`/`auto` 或 fallback 包含 `deepseek` 的配置，避免平台跑分误用 DeepSeek Web 工具计费
- 当前 `bench/harness.config.json` 的搜索顺序为 `serper -> tavily -> firecrawl -> duckduckgo -> 360`，抓取顺序为 `tavily -> firecrawl -> jina -> direct`，不包含 DeepSeek 搜索/抓取 Provider
- 每次运行的调试事件和结果写入 `bench/runs/`，日志不会同步到模型上下文

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `dsh` | 启动终端交互聊天 |
| `dsh prompt "任务"` | 单次执行并输出最终答案 |
| `dsh --config /path/config.json` | 使用指定配置 |
| `dsh --web-search` | 强制启用 web-search |
| `dsh --no-web-search` | 强制禁用 web-search |
| `dsh --web-fetch` | 强制启用 web-fetch |
| `dsh --no-web-fetch` | 强制禁用 web-fetch |
| `dsh config path` | 查看配置文件位置 |
| `dsh config validate` | 校验配置 |
| `dsh config show` | 查看最终生效配置 |
| `dsh config show --sources` | 查看配置来源 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm test` | 运行测试 |
| `npm run eval:mock` | 运行固定用例的 mock 评测 |
| `npm run eval:live -- --limit 5` | 用真实 Provider 跑前 5 题评测 |
| `npm run build` | 编译到 `dist/` |

## 配置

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

WEB_SEARCH_ENABLED=true
WEB_FETCH_ENABLED=true

DOUBAO_API_KEY=
DOUBAO_MODEL=
```

完整环境变量（包括 DuckDuckGo、360、Direct Fetch 的 Base URL/超时和 `DSH_EVENT_LOG`）见 [.env.example](.env.example)。

配置优先级：

```text
CLI 参数
-> --config 指定文件
-> 项目 .dsh/config.json
-> 旧版 dsh.config.json
-> 环境变量
-> 用户级 ~/.dsh/config.json
-> 内置默认值
```

模型、工具、Provider、fallback 和来源范围配置在 [.dsh/config.json](.dsh/config.json)，API Key 仍由 [.env.example](.env.example) 示例中的环境变量提供。

## 目录结构

```text
agent-program/
├── .dsh/                    # 项目级 Agent 配置
├── bench/                   # 平台调用脚本、基准配置和本地运行日志
├── docs/                    # 架构、设计和评测文档
├── eval/                    # 固定用例和 mock/live 评测器
└── src/
    ├── app/                 # dsh 入口、配置、聊天、TUI、检索预算/保护与证据收尾
    ├── core/
    │   ├── agent/
    │   ├── agent-loop/
    │   ├── config/
    │   ├── evidence/
    │   ├── llm/
    │   ├── report/
    │   ├── research/
    │   ├── retrieval/
    │   ├── runtime/         # 问题策略、运行时日期、证据日期
    │   ├── scope/
    │   ├── session/
    │   ├── system-prompt/
    │   ├── timeline/
    │   └── tools/
    ├── plugins/
    │   ├── attachment/
    │   ├── providers/       # DeepSeek、Seed
    │   ├── sources/         # 通用来源适配接口
    │   └── web/             # web-search、web-fetch、web-assets、web-image-search
    ├── attachment/
    ├── utils/
    ├── index.ts
    └── main.ts
```

## 文档

- [产品需求](docs/product-requirements.md)
- [项目架构](docs/architecture.md)
- [TUI 设计规范](docs/tui-style.md)
- [LLM 模块文档](docs/llm/index.md)
- [Web Search 插件设计](docs/web-search-plugin-design.md)
- [Web Assets 图片链接工具](docs/web-assets.md)
- [Web Image Search 图片搜索](docs/web-image-search.md)
- [网络梗回答评测](docs/meme-evaluation.md)
- [评测器使用说明](eval/README.md)
- [多 Backend 自适应搜索设计](docs/adaptive-multi-search-backends.md)
- [Tool Experience Memory 插件设计](docs/tool-experience-memory-plugin.md)
- [终端聊天说明](src/app/README.md)
