# 项目架构

## 目标

项目采用领域无关的 Agent Harness 结构，核心能力围绕需求规划、信息采集、证据分析和报告交付组织。具体网站、模型和附件通过插件接入，`core` 不绑定任何单一领域。

## 分层

```text
agent-program/
├── .dsh/                     # 项目级运行配置
└── src/
    ├── app/
    │   ├── config/            # .dsh 分层配置加载与合并
    │   ├── chat/              # 对话会话
    │   ├── cli/               # dsh 命令
    │   └── tui/               # 终端交互
    ├── core/
    │   ├── agent/             # Agent 定义和注册
    │   ├── agent-loop/        # 模型与工具执行循环
    │   ├── config/            # 通用运行配置
    │   ├── evidence/          # 来源、证据和结论
    │   ├── llm/               # 模型公共契约
    │   ├── report/            # 报告渲染
    │   ├── research/          # 研究 Brief 和计划
    │   ├── retrieval/         # 通用网页快照
    │   ├── runtime/           # 问题策略和无交互执行规则
    │   ├── scope/             # 来源、时间和预算边界
    │   ├── session/           # 进程内研究会话
    │   ├── system-prompt/     # 规划、研究和报告提示词
    │   ├── timeline/          # 事件时间线
    │   └── tools/             # Agent 工具契约和注册表
    ├── plugins/
    │   ├── attachment/        # 可选附件能力
    │   ├── memory/            # 工具经验记忆（设计）
    │   ├── providers/         # DeepSeek、Seed
    │   ├── web/
    │   │   ├── assets/       # web-assets 图片链接提取
    │   │   ├── search/        # web-search Agent Tool
    │   │   ├── fetch/         # web-fetch Agent Tool
    │   │   └── browser/       # web-browser Agent Tool
    │   └── sources/           # 通用资料源适配接口
    ├── attachment/            # 跨模块附件和快照类型
    ├── utils/                 # 通用工具
    ├── env.d.ts
    ├── index.ts
    └── main.ts
```

## 依赖方向

```text
app
  -> core
  -> plugins/providers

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

### 信息采集

1. `core/tools` 注册搜索、抓取、抽取和分析工具。
2. `plugins/sources` 提供具体来源实现。
3. `plugins/web/search` 提供可替换的搜索 Provider，并包装为 `web-search` Agent Tool。
4. `core/retrieval/snapshot.ts` 保存通用网页快照和资源清单。
5. 来源内容进入 `core/evidence/source.ts`。

Web Search 的详细插件设计见 [web-search-plugin-design.md](web-search-plugin-design.md)。
多 Backend 与自适应优先级设计见 [adaptive-multi-search-backends.md](adaptive-multi-search-backends.md)。

### 证据与归因

1. `core/evidence/evidence.ts` 保存原文引用、位置和置信度。
2. `core/evidence/claim.ts` 区分事实、相关性、因果假设和未知。
3. `core/timeline` 构建并排序事件时间线。
4. `core/system-prompt/researcher.ts` 约束核验和不确定性表达。

### 会话和执行

1. `core/session` 保存进程内消息、研究范围和运行状态。
2. `core/agent` 定义 Agent 身份、模型、系统提示词和工具。
3. `core/runtime` 对问题选择直接回答、时效搜索、资源定位或研究分析策略，不通过反问增加交互轮次。
4. `core/agent-loop` 执行可取消模型调用、工具参数校验、工具调用和结果写回。
5. `maxSteps`、`maxToolCalls` 和 `maxTokens` 在执行链路中生效；不设置整次 Agent 运行的总时长上限。
6. 搜索结果在写入模型消息前压缩；原始实体、重复查询和无进展由 Tool Guard 检测。搜索次数按问题类型预算控制，被拦截的查询不消耗已执行次数。
7. `maxSources` 是收尾上下文的软上限，`maxCandidateUrls` 是累计候选 URL 的硬安全上限；达到软预算、硬上限或检索无进展时，停止新增工具调用，并预留 Token 生成阶段性最终回答。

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

## 约定

- 核心模型保持领域无关。
- 外部网站数据先经过来源适配器，再转换为通用来源和证据。
- 关键结论必须保留来源与证据关联。
- 自动搜索、抓取和工具执行能力实现前，不得在文档中宣称已经具备。
- 单元测试按 `tests/core`、`tests/app` 和 `tests/plugins` 对应组织。
