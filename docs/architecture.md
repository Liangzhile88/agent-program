# 项目架构

## 目标

项目采用领域无关的 Agent Harness 结构，核心能力围绕需求规划、信息采集、证据分析和报告交付组织。具体网站、模型和附件通过插件接入，`core` 不绑定任何单一领域。

## 分层

```text
agent-program/
├── .dsh/                       # 项目级运行配置
├── bench/                      # 平台调用脚本、基准配置和本地运行日志
├── docs/                       # 架构与设计文档
├── eval/                       # 固定用例和 mock/live 评测器
└── src/
    ├── app/
    │   ├── config/             # .dsh 分层配置加载、合并与校验
    │   ├── chat/               # 对话会话与生命周期
    │   ├── cli/                # dsh 命令与单次执行事件日志
    │   ├── tui/                # 终端交互
    │   ├── prompt.ts           # 系统提示词与工具使用约束
    │   ├── tools.ts            # 按配置组装 Web 工具和 Provider 路由
    │   ├── tool-output.ts      # 写入模型前的工具结果压缩
    │   ├── tool-events.ts      # 终端工具事件格式化
    │   ├── research-budget.ts  # 按题型分配搜索预算
    │   ├── research-guard.ts   # 检索预算、漂移、重复、无进展与证据停止
    │   ├── evidence-completion.ts # 数量/出处/日期证据完成判断
    │   ├── evidence-coverage.ts   # 证据覆盖度维度与停止条件
    │   └── finalization-evidence.ts # 收尾来源重建与日期对齐
    ├── core/
    │   ├── agent/              # Agent 定义和注册
    │   ├── agent-loop/         # 模型与工具执行循环、预算与收尾
    │   ├── config/             # 通用运行配置
    │   ├── evidence/           # 来源、证据和结论模型
    │   ├── llm/                # 模型公共契约
    │   ├── report/             # 报告渲染模型
    │   ├── research/           # 研究 Brief 和计划
    │   ├── retrieval/          # 通用网页快照
    │   ├── runtime/            # 问题策略、运行时日期、证据日期
    │   ├── scope/              # 来源、时间和预算边界
    │   ├── session/            # 进程内研究会话
    │   ├── system-prompt/      # 规划、研究和报告提示词
    │   ├── timeline/           # 事件时间线
    │   └── tools/              # Agent 工具契约、校验和注册表
    ├── plugins/
    │   ├── attachment/         # 附件能力
    │   ├── providers/          # DeepSeek、Seed
    │   ├── sources/            # 通用资料源适配接口
    │   └── web/
    │       ├── assets/         # web-assets 图片链接和附件读取
    │       ├── images/         # web-image-search 图片搜索
    │       ├── search/         # web-search 工具、Provider 与路由
    │       ├── fetch/          # web-fetch 工具、Provider、质量检查与路由
    │       └── shared/         # HTTP、错误、查询适配、来源转换、健康和诊断
    ├── attachment/             # 跨模块附件和快照类型
    ├── utils/                  # 通用工具
    ├── env.d.ts
    ├── index.ts
    └── main.ts
```

## 依赖方向

```text
app
  -> core
  -> plugins/providers
  -> plugins/web

core/agent-loop
  -> core/agent
  -> core/tools
  -> core/llm

core/runtime
  -> core/agent-loop
  -> core/agent
  -> core/tools

core/research
  -> core/evidence
  -> core/timeline
  -> core/report

plugins/sources
  -> core/retrieval
  -> core/tools
```

禁止的反向依赖：

- `core` 不得导入 `app` 或 `plugins`。
- `core/llm` 不得导入具体 Provider。
- `core/evidence` 不得导入具体网站采集实现。
- 领域来源不得把自身数据类型放进 `core`。

## 核心流程

### 需求理解和规划

1. `core/research/brief.ts` 定义研究问题、目标、交付物和未知项。
2. `core/scope` 确定来源域名、时间范围、步骤和 Token 预算。
3. `core/system-prompt/planner.ts` 生成规划约束。
4. `core/research/plan.ts` 生成可执行任务。

### 信息采集与多后端路由

1. `app/tools.ts` 根据配置创建 `web-search`、`web-fetch`、`web-assets`、`web-image-search` 和对应 Provider。
2. Search Provider 支持 DeepSeek、Serper、Tavily、Firecrawl、DuckDuckGo、360；Fetch Provider 支持 DeepSeek、Tavily、Firecrawl、Jina、Direct。
3. 固定 Provider 可配置 `fallbackProviders` 使用 `OrderedSearchProvider` / `OrderedFetchProvider` 顺序回退；`auto` 使用进程内自适应路由（搜索仅纳管已配置 Key 的 DeepSeek/Serper/Tavily，抓取仅纳管 DeepSeek/Tavily）。
4. Fetch 在返回前通过 `assessFetchedPageQuality` 检查正文质量；验证码、人机校验、登录/Cookie/付费墙提示或有效正文过短时继续尝试下一后端，全部低质量时返回最佳低质量页面。
5. Provider 尝试、降级过滤条件、低质量原因、缓存命中和最终选择通过 `plugins/web/shared/diagnostics.ts` 发出诊断事件。
6. `core/tools` 统一工具 Schema 校验；外部结果经过 `ResearchScope` 域名过滤、URL 去重后转换为 `SourceDocument`。
7. `core/retrieval/snapshot.ts` 保存通用网页快照和资源清单。

Web Search 的详细插件设计见 [web-search-plugin-design.md](web-search-plugin-design.md)。
多 Backend 与自适应优先级设计见 [adaptive-multi-search-backends.md](adaptive-multi-search-backends.md)。

### 证据、日期与归因

1. `core/evidence/evidence.ts` 保存原文引用、位置和置信度。
2. `core/evidence/claim.ts` 区分事实、相关性、因果假设和未知。
3. `core/runtime/runtime-date.ts` 在每次会话发送时提供运行时当前日期、时区和 UTC 偏移，无法获取日期时给出保守限制。
4. `core/runtime/evidence-date.ts` 从标题、摘要和正文提取、规范化并合并中文/ISO/斜杠/点号日期线索。
5. `core/runtime/question-policy.ts` 识别问题类型、数量题、出处题、截止日期题和附件题，并生成对应策略提示。
6. `core/timeline` 构建并排序事件时间线。
7. `core/system-prompt/researcher.ts` 约束核验和不确定性表达。

### 会话、检索保护与收尾

1. `app/chat/agent-session.ts` 在进程内保存对话历史；每次 `send()` 重新组装日期提示、问题策略、证据覆盖度提示和附件提示。
2. `app/research-budget.ts` 按问题类型给出搜索预算：
   - 默认/时效/资源题：初始 4，最高 8，候选 URL 80。
   - 梗/研究题：初始 5，最高 10，候选 URL 160。
   - 数量题：初始 5，最高 10，无进展容忍 5，候选 URL 160。
   - 带截止日期题：最高 10，无进展容忍 4，候选 URL 160。
3. `app/research-guard.ts` 在本轮维护查询锚点、已执行查询、候选 URL、连续无进展、拦截计数和证据状态。被漂移/重复拦截或执行失败的搜索不消耗已执行次数。
4. `app/evidence-completion.ts` 对数量题、出处题和截止日期题检查关键字段并允许提前收尾。
5. `app/evidence-coverage.ts` 动态提取实体、目标属性、时间/截止日期、来源交叉验证维度；覆盖充分时提前停止，部分覆盖且仍缺关键维度时在剩余预算内继续检索，资源/链接定位题不通过覆盖度自动提前收尾。
6. `app/tool-output.ts` 在写入模型消息前压缩工具结果：搜索最多 8 条、摘要约 320 字；抓取单次最多 12,000 字符并保留偏移；图片最多 5 条。
7. `core/agent-loop` 执行可取消模型调用、工具参数校验、工具调用和结果写回；`maxSteps`、`maxToolCalls`、`maxTokens` 和 `finalizationReserveTokens` 生效，不设置整次运行的总时长上限。
8. `app/finalization-evidence.ts` 从当前轮工具消息重建收尾证据来源，合并日期线索，按与题目截止日期匹配程度排序并标注“证据日期对齐”；`maxSources` 是收尾上下文软上限，`maxCandidateUrls` 是候选 URL 硬上限。
9. 达到软预算、硬上限、无新进展、证据完成或覆盖充分条件后，停止新增工具调用并预留 Token 生成最终回答。

### 本地诊断事件

`app/cli/once.ts` 在设置 `DSH_EVENT_LOG` 时向本地 JSONL 追加：

- Agent Loop 事件：`model-start`、`model-end`、`tool-start`、`tool-end`、`tool-error`、`budget-exhausted`、`finalization-start`、`complete`（工具输出只记录控制流摘要）
- Provider 事件：`web-search-attempt`、`web-fetch-attempt`、`web-fetch-selected`、`web-fetch-cache`
- Provider 请求状态与输入图片统计

日志写入失败不会影响 Agent 运行；错误信息经过密钥/Token 脱敏，日志不发送给模型。

### 报告交付

1. `core/report/markdown.ts` 根据主张、事件和来源生成带引用的报告。
2. `app` 负责输出到 TTY、stdout 或报告文件。

### 终端入口

```text
dsh
dsh prompt "任务内容"
dsh prompt "整理官方公告" > report.md
dsh --config /path/config.json
```

配置优先级由 `app/config` 统一处理：

```text
CLI
-> --config
-> 项目 .dsh
-> 旧版 dsh.config.json
-> 环境变量
-> 用户 ~/.dsh
-> 默认值
```

平台接入入口 `bench/harness-dsh.mjs` 读取 `bench/harness.config.json`，按 `<program> --baseurl <模型地址> --key <临时凭据> prompt "<完整提示词>"` 调用构建产物，并拒绝会使用 DeepSeek Web 工具计费的 benchmark 配置。

## 约定

- 核心模型保持领域无关。
- 外部网站数据先经过来源适配器，再转换为通用来源和证据。
- 关键结论必须保留来源与证据关联。
- 文档必须区分已实现能力与规划能力，不得把未实现功能描述成现成能力。
- 单元测试按 `tests/core`、`tests/app`、`tests/plugins` 对应组织，评测用例位于 `eval/`。
