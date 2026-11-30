# dsh CLI TUI 视觉与交互规范

## 1. 定位

`dsh` 是一个保留终端滚动历史的多轮聊天工具，不是全屏网页，也不会替换终端用户的现有操作习惯。

界面需要让用户始终知道：

- 当前所在目录。
- 当前 Provider 和模型。
- 是否处于 ready、responding 或 failed 状态。
- 当前会话包含多少条消息。
- 如何中断、清空、切换模型或退出。

视觉方向借鉴 lazygit、k9s、btop 和 GitHub CLI 等终端工具的通用模式，不复制其他产品的品牌素材。

## 2. 当前实现范围

已实现：

- 滚动式聊天记录，不使用 fullscreen alternate screen。
- 圆角状态卡、快速开始卡、会话快照卡和命令面板。
- 顶部品牌区、Provider、模型、ready 状态、消息数和当前目录。
- DeepSeek、Serper、Tavily 搜索后端配置状态与 `AUTO/Direct` 路由模式。
- Web 工具能力摘要，以及随终端宽度变化的紧凑布局。
- `[model] You ›` 输入提示。
- 流式回答。
- 回答结束后显示完成状态和消息数。
- 带工具调用和 Markdown 的回答使用蓝色 `RESPONSE` 卡片阅读视图。
- Markdown 标题、粗体、列表、引用、代码块和表格按终端宽度重新排版。
- Markdown 链接和裸 URL 使用 OSC 8 终端超链接，卡片中的显示文字仍可点击。
- 回答卡片后提供 `LINKS / OPEN` 原始 URL 回退区，兼容不识别 OSC 8 的终端。
- 工具调用使用独立 `TOOL` 卡片显示运行、完成、引擎、查询和错误信息。
- DeepSeek 与豆包 Seed Provider 切换。
- `web-search` 工具状态、查询和结果数量。
- `web-fetch` 页面地址、正文长度和截断状态。
- `/help`、`/status`、`/provider`、`/model`、`/system`、`/clear`、`/quit`。
- `Ctrl+C` 中断当前回答，空闲时退出。
- `dsh prompt` 非交互单次执行。
- `dsh --config` 配置文件。
- `--no-color`、`NO_COLOR`、`CLICOLOR=0` 和 `TERM=dumb` 回退。

后续研究阶段预留：

- 右侧 Context 面板。
- 更完整的工具执行卡片和来源展开。
- Diff 面板。
- 审批弹层。
- 命令面板、鼠标和多行输入。

这些能力在当前聊天版本中尚未实现，不应在说明中描述成现成功能。

## 3. 命令入口

```text
dsh
dsh prompt "任务内容"
dsh prompt "整理官方公告" > report.md
dsh --help
dsh --config /path/config.json
```

交互模式与非交互模式使用不同输出策略：

| 模式 | stdout | stderr |
| --- | --- | --- |
| `dsh` | 状态、对话、流式回答 | 无法进入 TTY 等启动错误 |
| `dsh prompt` | 完整最终答案 | 配置、网络、Provider 和解析错误 |

单次模式先缓冲完整答案，成功后一次性写入 stdout，避免把失败前的不完整内容写入报告文件。

## 4. 当前布局

实际宽屏布局：

```text
╭─ DSH  //  RESEARCH AGENT ────────────────────────────────────────────────────────────────────────╮
│ STATUS      ● READY  ·  DeepSeek  ·  deepseek-flash                                              │
│ SESSION     0 messages                                                                           │
│ WORKSPACE   ~/Downloads/agent-program                                                            │
│ SEARCH      AUTO · ADAPTIVE   ● DeepSeek   ● Serper   ● Tavily                                   │
│ TOOLS       web-search  ·  web-fetch  ·  web-assets  ·  web-image-search                         │
╰──────────────────────────────────────────────────────────────────────────────────────────────────╯

╭─ QUICK START ────────────────────────────────────────────────────────────────────────────────────╮
│ › 输入任务，按 Enter 发送                                                                        │
│ commands  /help  /status  /quit                                                                  │
╰──────────────────────────────────────────────────────────────────────────────────────────────────╯

[deepseek-flash] You › 请概括事件溯源的基本流程

╭─ TOOL  /  WEB-SEARCH ────────────────────────────────────────────────────────────────────────────╮
│ STATUS    ● COMPLETE  491ms                                                                      │
│ ENGINE    SERPER                                                                                 │
│ QUERY     唐飞虎 是谁                                                                            │
│ RESULTS   20                                                                                     │
╰──────────────────────────────────────────────────────────────────────────────────────────────────╯

╭─ RESPONSE  //  DEEPSEEK-FLASH ───────────────────────────────────────────────────────────────────╮
│ ◆ 事件概览                                                                                       │
│ ────────────────────────────────────────────────────────────────────────────                     │
│                                                                                                  │
│ ▌ 核心事实                                                                                       │
│                                                                                                  │
│   • 多项信息可以确认。                                                                           │
│                                                                                                  │
│ ┌────────┬──────────────────┐                                                                    │
│ │ 层级   │ 内容             │                                                                    │
│ ├────────┼──────────────────┤                                                                    │
│ │ 已确认 │ 时间、地点和职位 │                                                                    │
│ │ 未知   │ 下一站去向       │                                                                    │
│ └────────┴──────────────────┘                                                                    │
╰──────────────────────────────────────────────────────────────────────────────────────────────────╯
✓ complete · 2 messages

[deepseek-flash] You ›
```

展开搜索引擎状态：

```text
╭─ SEARCH FABRIC ──────────────────────────────────────────────────────────────────────────────────╮
│ ROUTER      AUTO · ADAPTIVE                                                                      │
│ AVAILABLE   3/3 configured                                                                       │
│                                                                                                  │
│ DEEPSEEK    ● configured   SEARCH · FETCH                                                        │
│ SERPER      ● configured   SEARCH · IMAGES                                                       │
│ TAVILY      ● configured   SEARCH · FETCH · IMAGES                                               │
│                                                                                                  │
│ POLICY      quality · latency · fallback · exploration                                           │
╰──────────────────────────────────────────────────────────────────────────────────────────────────╯
```

布局原则：

- 顶部状态卡使用固定字段列展示状态、会话、工作目录、搜索引擎和工具能力。
- 搜索行直接显示路由模式和 DeepSeek、Serper、Tavily 的配置状态，密钥值不会进入界面。
- 卡片使用完整圆角边框，内容按终端可视宽度补空格，中文全角字符也参与宽度计算。
- 宽屏把搜索后端压缩为一行；窄屏拆成两行，确保三个后端名称都完整可见。
- 窄屏只显示在线工具数量和 `/status` 入口，完整工具列表和搜索能力在状态面板中展开。
- 对话按输入顺序向下追加，依赖终端自身滚动。
- 每轮回答前显示 `◆ dsh / <model>`，避免模型输出与用户输入混淆。
- 回答完成后显示 `✓ complete · N messages`，给用户明确的轮次结束信号。
- 当前版本不划分左右面板；120 列左右仍以对话可读性优先。
- `/help` 使用分组命令面板，`/status` 使用键值式会话快照面板。
- `/web-search` 使用 `SEARCH FABRIC` 面板展示路由、可用后端和能力矩阵。
- 回答卡片边框、标题横线和 Markdown 表格边框使用 info 蓝色；错误工具卡片使用 danger 红色。
- 表格按内容分配列宽，中文按双列宽度换行，表格不会超过终端可用宽度。

普通 ChatSession 仍逐段流式输出；带工具的 Agent Loop 回答在完整生成后使用 Markdown 阅读视图，以保证表格和代码块可以整体对齐。

链接规则：

- `[标题](https://...)` 会显示为可点击标题，并保留原始 URL 作为兼容回退。
- 裸 `https://...` URL 会被包装为 OSC 8 超链接。
- 工具卡片中的抓取地址、来源地址和图片 URL 同样使用 OSC 8。
- 只允许 `http:` 和 `https:` 目标，其他协议不会生成超链接。
- OSC 控制序列不计入终端可见宽度，换行和截断后仍保留完整点击目标。

后续若增加右侧 Context 面板，应仅在 `>= 140` 列启用。窄屏必须自动回退为单栏，不影响聊天和输入。

## 5. 配色

当前实现使用 ANSI 256 色：

| 语义 | 256 色 | 用途 |
| --- | --- | --- |
| accent | `79` | `dsh` 名称、焦点、主要操作 |
| info | `75` | Provider、引用和链接 |
| muted | `244` | 路径、模型、消息数、分隔线 |
| reasoning | `141` | 模型回答标签、计划和推理 |
| success | `114` | ready、成功和完成 |
| warning | `220` | 中断、等待和潜在风险 |
| danger | `210` | 失败、异常和破坏性操作 |

建议对应的 RGB 设计值：

| Token | RGB |
| --- | --- |
| `accent.primary` | `#63E6BE` |
| `accent.info` | `#67C9F7` |
| `accent.reasoning` | `#B8A1F8` |
| `text.muted` | `#7F8C9B` |
| `state.success` | `#4ADE80` |
| `state.warning` | `#FACC15` |
| `state.danger` | `#FB7185` |

配色规则：

- 青色只用于品牌、焦点和主要操作。
- 紫色用于模型回答、计划和推理，不用于普通装饰。
- 黄色用于中断和风险提示。
- 红色只用于真实错误。
- 绿色只用于 ready、成功和完成。
- 颜色不能成为唯一信息来源；状态必须同时显示文字。

## 6. 字体、符号和层级

使用终端原生等宽字体。

- 应用名、关键状态使用粗体。
- 正文使用终端默认前景色。
- 路径、模型和消息数使用 muted。
- 不使用 Emoji 表示核心状态。
- 中文和英文混排必须由终端宽度正确处理。

当前符号：

```text
╭ ╮ │ ╰ ╯   圆角面板
◆           Agent 回答
›           输入提示
● / ○       enabled / disabled
✓           操作成功或回答完成
!           已中断或警告
×           错误
·           行内信息分隔
```

搜索引擎状态：

```text
● configured   已检测到对应 API Key，可参与当前工具路由
○ no key       未配置对应 API Key
AUTO ADAPTIVE  根据质量、延迟、失败和探索策略自动选择后端
PINNED         固定使用配置指定的单一后端
```

ASCII 环境可回退为：

```text
┌ ┐ │ └ ┘   面板
*           Agent 回答
>   输入提示
+   成功
!   警告
x   错误
-   分隔线
```

## 7. 对话消息

用户消息：

```text
[deepseek-flash] You › 用户输入
```

模型回答：

```text
◆ dsh / deepseek-flash
流式输出正文...
✓ complete · N messages
```

规则：

- 用户输入由 readline 保留在滚动历史中，不在提交后重复打印。
- 输入提示使用 muted 显示当前模型，`You` 使用 accent 色。
- 模型回答标签使用 reasoning 色，应用名使用 accent 色，模型名使用 muted。
- 流式正文使用默认正文颜色。
- 回答结束后显示完成状态，并保留一个空行，形成清晰的轮次边界。
- 当前输入区为单行；多行输入属于后续增强。
- 终端宽度变化由终端自身负责换行，不手动截断中文正文。

## 8. 状态表达

| 状态 | 文案 | 符号 | 颜色 |
| --- | --- | --- | --- |
| 空闲 | `ready` | `●` | success |
| 流式回答 | Provider 标签和模型名 | `dsh` | reasoning/muted |
| 已中断 | `已中断当前回答` | `!` | warning |
| 错误 | 错误消息 | `×` | danger |
| 操作成功 | `已切换...`、`已更新...` | `✓` | success |
| 会话结束 | `会话已结束` | 无 | muted |

启用 `web-search` 时，先显示工具调用和结果摘要，再显示最终回答。当前 Agent Loop 模式不显示逐 token 流式文本；用户仍可按 `Ctrl+C` 取消。

工具卡片中的 `ENGINE` 字段会显示实际命中的 `DEEPSEEK`、`SERPER`、
`TAVILY` 或 `AUTO ROUTER`，便于区分规划模型和检索后端。

后续增加 spinner 时：

- 使用单字符动画。
- 周期约 `100ms`。
- 不额外制造打字机效果。
- 尊重低动态和无动画模式。

## 9. 交互命令

| 命令 | 行为 |
| --- | --- |
| `/help` | 显示交互命令 |
| `/status` | 显示核心模型、检索路由、搜索引擎和工具能力 |
| `/provider` | 查看可用 Provider |
| `/provider deepseek` | 切换到 DeepSeek |
| `/provider seed` | 切换到豆包 Seed |
| `/model` | 查看当前模型 |
| `/model <name>` | 使用当前 Provider 切换模型 |
| `/system` | 查看当前系统提示词 |
| `/system <prompt>` | 更新系统提示词 |
| `/web-search` | 查看搜索引擎、路由模式和能力矩阵 |
| `/web-fetch` | 查看网页抓取开关 |
| `/clear` | 清屏并清空会话 |
| `/quit`、`/exit` | 退出 |

命令使用文字输入，不依赖图形菜单。未知命令必须显示错误，并提示执行 `/help`。

Provider 或模型切换失败时，保留原 Provider，不得留下半切换状态。

## 10. 输入和快捷键

```text
[deepseek-flash] You ›
```

当前支持：

| 按键 | 行为 |
| --- | --- |
| `Enter` | 提交当前输入 |
| `Ctrl+C` | 回答中中断；空闲时退出 |
| `Up` / `Down` | readline 历史输入 |
| `/` | 输入交互命令 |

规则：

- 空输入不提交。
- 生成回答期间不重复打印提示符。
- 中断后恢复 `[model] You ›`，可以继续下一轮。
- 错误不能导致整个 TUI 意外退出。
- 切换 Provider 或模型失败时，同样恢复输入提示。

## 11. 单次执行样式

`dsh prompt` 不属于 TUI，不输出状态栏、颜色标签或运行进度：

```bash
dsh prompt "整理官方公告" > report.md
```

要求：

- stdout 只包含完整最终答案。
- 错误写入 stderr。
- 管道或文件重定向时禁用颜色。
- 失败时不向 stdout 写入半截答案。
- 成功退出码为 `0`，失败为非零。

## 12. 配置文件

```bash
dsh --config /path/config.json
dsh prompt "整理官方公告" --config /path/config.json
```

配置优先级：

```text
命令行参数 > JSON 配置文件 > 环境变量 > 内置默认值
```

配置错误必须在启动前显示，不进入 TUI。项目配置位于 `.dsh/config.json`，可使用 `dsh config show --sources` 检查最终生效值和来源。

## 13. 终端兼容

- 当前实现使用 ANSI 256 色。
- `--no-color`、`NO_COLOR`、`CLICOLOR=0`、`TERM=dumb` 或非 TTY 时关闭颜色。
- 非 TTY 环境不启动交互模式；提示用户使用 `dsh prompt`。
- 不使用 alternate screen，保留 shell 滚动历史。
- 不使用鼠标作为必要操作方式。
- 当前不绘制复杂边框，降低双宽中文导致的错位风险。

后续增加边框时：

- Unicode box drawing 可用时使用单线边框。
- 不支持时回退到 ASCII。
- 正确处理中文、日文等双宽字符。

## 14. 可访问性

- 状态同时使用文字、符号和颜色。
- 关闭颜色后仍能区分用户、模型、成功和错误。
- 所有核心操作都可以只用键盘完成。
- 不使用快速闪烁。
- 错误信息说明发生了什么，并尽可能指出下一步。
- 不在回答过程中清空历史，除非用户执行 `/clear`。

## 15. 当前验收清单

- [x] `dsh` 可进入交互聊天。
- [x] Provider、模型和消息数显示在顶部。
- [x] 回答以流式方式追加到终端。
- [x] `Ctrl+C` 可中断回答。
- [x] `/provider` 和 `/model` 切换失败时不会破坏当前会话。
- [x] `dsh prompt` 的 stdout 只包含最终答案。
- [x] `--config` 支持交互和单次模式。
- [x] `NO_COLOR` 和 `--no-color` 可关闭颜色。
- [x] 非 TTY 环境不会误启动交互模式。
- [x] 启用 web-search 时显示工具状态和结果摘要。

后续研究 UI 的验收项，应在工具卡片、审批和 Diff 真正实现后再加入。
