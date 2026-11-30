# api-key

适用场景：创建模型客户端前，统一读取并验证 API Key，避免把鉴权逻辑分散到适配器中。

```ts
import { resolveLlmApiKey } from "../../src/core/llm/api-key.js";

const apiKey = resolveLlmApiKey("  secret-from-vault  ");
console.log(apiKey);
```

结果是去除首尾空白后的 `secret-from-vault`。如果传入空字符串，或未传入参数且环境变量 `LLM_API_KEY` 为空，函数会抛出 `LlmConfigurationError`。
