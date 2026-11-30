# call-config

适用场景：为模型适配器统一生成 Base URL、模型名称、密钥和超时配置。

```ts
import { loadLlmCallConfig } from "../../src/core/llm/call-config.js";

const config = loadLlmCallConfig({
  apiKey: "test-key",
  baseUrl: "https://llm.example.com/v1/",
  model: "example-model",
  timeoutMs: 30_000,
});

console.log(config.baseUrl);
```

输出为不带末尾斜杠的 `https://llm.example.com/v1`。缺少 `LLM_BASE_URL`、模型名称或密钥，或者 URL 协议无效时，会抛出 `LlmConfigurationError`。
