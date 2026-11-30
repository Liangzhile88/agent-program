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
- 顶部状态栏和分隔线。
- `You ›` 输入提示。
- 流式回答。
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
dsh  ~/Downloads/agent-program
DeepSeek/deepseek-flash  ● ready  0 messages
────────────────────────────────────────────────────────────────
输入问题开始聊天，/help 查看命令，/quit 退出。

You › 请概括事件溯源的基本流程

dsh  deepseek-flash
事件溯源通常包含...

You ›
```

布局原则：

- 顶部固定显示应用名和当前目录。
- 第二行显示 Provider、模型、状态和消息数。
- 对话按输入顺序向下追加，依赖终端自身滚动。
- 每轮回答前显示 `dsh <model>`，避免模型输出与用户输入混淆。
- 当前版本不划分左右面板；120 列左右仍以对话可读性优先。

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
›   输入提示
●   ready
✓   操作成功
!   已中断或警告
×   错误
─   分隔线
```

ASCII 环境可回退为：

```text
>   输入提示
*   ready
+   成功
!   警告
x   错误
-   分隔线
```

## 7. 对话消息

用户消息：

```text
You › 用户输入
```

模型回答：

```text
dsh  deepseek-flash
流式输出正文...
```

规则：

- 用户输入由 readline 保留在滚动历史中，不在提交后重复打印。
- 模型回答标签使用 reasoning 色，模型名使用 muted。
- 流式正文使用默认正文颜色。
- 回答结束后保留一个空行，形成清晰的轮次边界。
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

后续增加 spinner 时：

- 使用单字符动画。
- 周期约 `100ms`。
- 不额外制造打字机效果。
- 尊重低动态和无动画模式。

## 9. 交互命令

| 命令 | 行为 |
| --- | --- |
| `/help` | 显示交互命令 |
| `/status` | 显示 Provider、模型和消息数 |
| `/provider` | 查看可用 Provider |
| `/provider deepseek` | 切换到 DeepSeek |
| `/provider seed` | 切换到豆包 Seed |
| `/model` | 查看当前模型 |
| `/model <name>` | 使用当前 Provider 切换模型 |
| `/system` | 查看当前系统提示词 |
| `/system <prompt>` | 更新系统提示词 |
| `/clear` | 清屏并清空会话 |
| `/quit`、`/exit` | 退出 |

命令使用文字输入，不依赖图形菜单。未知命令必须显示错误，并提示执行 `/help`。

Provider 或模型切换失败时，保留原 Provider，不得留下半切换状态。

## 10. 输入和快捷键

```text
You ›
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
- 中断后恢复 `You ›`，可以继续下一轮。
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
