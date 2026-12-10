# dsh 配置

`config.json` 是当前项目的运行配置，API Key 仍从项目 `.env` 或系统环境变量读取。

`webSearch.provider` 支持：

```text
deepseek | serper | tavily | auto
```

`auto` 只使用当前已配置 API Key 的 Provider，并在结果为空或质量过低时串行尝试第二个 Provider。

`webFetch.provider` 同样支持 `auto`。当前顺序为 DeepSeek Fetch，失败后尝试 Tavily Extract。

`scope.maxTokens` 是整个 Agent Run 的 Token 预算。
`scope.finalizationReserveTokens` 是为最终回答预留的额度；达到软预算后停止新增工具调用，并使用已有资料生成回答。

`scope.maxSources` 是最终回答阶段的软来源上限：达到后不会中断搜索，只会限制放入收尾上下文的来源数量。
`scope.maxCandidateUrls` 是本轮累计候选 URL 的硬安全上限，默认 80；达到后停止继续搜索，并进入收尾回答。

搜索次数统一预算：所有题型最多 8 次。被查询漂移或重复检测拦截的调用不计入已执行搜索次数。

搜索工具进入模型上下文前最多保留 5 条精简结果。完整工具结果仍用于 TUI 和运行分析。

评测：

```bash
npm run eval:mock
npm run eval:live -- --limit 5
```

`eval:mock` 使用固定用例和 fixture 搜索，适合比较预算与收尾行为；`eval:live` 使用真实 Provider，适合人工查看回答质量。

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
