# dsh 配置

`config.json` 是当前项目的运行配置，API Key 仍从项目 `.env` 或系统环境变量读取。

`webSearch.provider` 支持：

```text
deepseek | serper | tavily | auto
```

`auto` 只使用当前已配置 API Key 的 Provider，并在结果为空或质量过低时串行尝试第二个 Provider。

`webFetch.provider` 同样支持 `auto`。当前顺序为 DeepSeek Fetch，失败后尝试 Tavily Extract。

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
