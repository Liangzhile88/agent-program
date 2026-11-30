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

## Web Search

默认在检测到 `DEEPSEEK_SEARCH_API_KEY` 或 `DEEPSEEK_API_KEY` 时启用 `web-search`。也可以显式控制：

```bash
dsh --web-search
dsh --no-web-search
dsh prompt --web-search "查询湛江明天的天气"
```

工具执行状态在交互模式输出到终端；`dsh prompt` 将工具进度写入 stderr，最终答案仍只写入 stdout。

`web-fetch` 默认与 web-search 一起启用，可以抓取明确 URL 的 Markdown 正文：

```bash
dsh --web-fetch
dsh --no-web-fetch
dsh prompt --web-fetch "读取 https://example.com/article 并总结"
```

正文默认最多返回 12,000 字符，模型可以通过 `maxChars` 调整，硬上限为 50,000。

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

DOUBAO_API_KEY=
DOUBAO_MODEL=
```

应用启动时会尝试读取项目根目录的 `.env`。API Key 建议只放在 `.env` 或系统凭证中。

默认系统提示词和版本号位于 `src/app/prompt.ts`。可通过 `--system`、`CHAT_SYSTEM_PROMPT` 或配置文件中的 `systemPrompt` 覆盖。

## 当前边界

- 启用 `web-search` / `web-fetch` 时，模型可以通过 Agent Loop 调用外部公开来源。
- 对话保存在内存中，退出后不会恢复。
- 研究计划和证据流水线的数据模型已经存在，完整自动化研究流程仍在建设中。
- TUI 不进入全屏 alternate screen，保留终端滚动历史。
