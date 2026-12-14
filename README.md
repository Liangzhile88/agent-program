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

- `dsh` 多轮终端聊天
- `dsh prompt` 单次执行
- DeepSeek 与豆包 Seed 文本模型
- 流式输出、超时和可重试错误
- 可取消的非流式 Agent 模型调用与 Token usage 上报
- 工具参数 Schema 校验、失败自恢复和工具调用预算
- 搜索模型视图压缩：默认只向模型提供 5 条来源和简短摘要
- 原始实体锚定、查询漂移拦截、重复查询和无进展检测
- 所有题型统一 8 次搜索预算，被拦截查询不消耗搜索次数
- 收尾来源软上限和候选 URL 硬安全上限分离
- 最终回答 Token 预留，以及预算或无进展触发后的强制收尾
- 稳定知识、时效信息、资源定位和研究分析的一次性策略路由
- 不主动追问澄清；歧义问题在一次回答中列出假设和可能解释
- 回答优先使用短段落和列表，不显示 Markdown 表格
- Agent 运行不设总时长时间上限，单次网络请求仍保留超时
- 进程内 Session 和研究范围预算
- 研究 Brief、任务计划和通用工具注册
- 来源、证据、结论和时间线模型
- 带引用的 Markdown 研究报告
- 通用网页快照和资源清单
- DeepSeek `web-search` Provider 和 Agent Tool
- Serper 和 Tavily `web-search` Provider
- DeepSeek `web-fetch` Provider 和 Agent Tool
- Tavily Extract Fetch fallback
- `web-assets` 网页与 GitHub 图片链接提取
- `web-image-search` Serper/Tavily 关键词图片搜索

自动搜索、网页抓取工具编排和完整因果分析流水线仍在建设中。当前聊天不会自行声称已经联网检索。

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
WEB_SEARCH_ENABLED=true
SERPER_API_KEY=
TAVILY_API_KEY=
FIRECRAWL_API_KEY=
DEEPSEEK_FETCH_API_KEY=
WEB_FETCH_ENABLED=true

DOUBAO_API_KEY=
DOUBAO_MODEL=
```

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

模型、工具和来源范围配置在 [.dsh/config.json](.dsh/config.json)，API Key 仍由 [.env.example](.env.example) 示例中的环境变量提供。

## 目录结构

```text
agent-program/
├── .dsh/                    # 项目级 Agent 配置
├── eval/                    # 固定用例和 mock/live 评测器
└── src/
    ├── app/                 # dsh 入口、配置、聊天和 TUI
    ├── core/
    │   ├── agent/
    │   ├── agent-loop/
    │   ├── config/
    │   ├── evidence/
    │   ├── llm/
    │   ├── report/
    │   ├── research/
    │   ├── retrieval/
    │   ├── scope/
    │   ├── session/
    │   ├── system-prompt/
    │   ├── timeline/
    │   └── tools/
    ├── plugins/
    │   ├── providers/       # DeepSeek、Seed
    │   ├── sources/         # 通用来源适配接口
    │   └── web/             # web-search、web-fetch、web-browser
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
