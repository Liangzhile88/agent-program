# Web Tools

当前实现 `web-search`，使用 DeepSeek Search API。

## 配置

```dotenv
DEEPSEEK_SEARCH_API_KEY=
# 可回退到 DEEPSEEK_API_KEY 或 LLM_API_KEY
DEEPSEEK_SEARCH_BASE_URL=https://api.deepseek.com
DEEPSEEK_SEARCH_TIMEOUT_MS=15000
```

## 组装

```ts
import {
  createDefaultDeepSeekSearchProvider,
  createWebSearchTool,
  SearchProviderRegistry,
} from "./index.js";
import { createResearchScope } from "../../core/scope/index.js";

const registry = new SearchProviderRegistry([
  createDefaultDeepSeekSearchProvider(),
]);
const webSearch = createWebSearchTool({
  registry,
  scope: createResearchScope(),
});
```

`web-search` 返回经过 `ResearchScope` 域名过滤和 URL 去重后的来源。结果只包含摘要，不会内嵌完整网页正文；需要正文时对具体结果 URL 调用 `web-fetch`。

后续 `web-fetch` 和 `web-browser` 会与 `web-search` 并列放在 `plugins/web` 下。
