# error

适用场景：区分配置错误、模型提供方错误和普通异常，并按错误类型决定是否提示用户或重试。

```ts
import {
  LlmConfigurationError,
  loadLlmCallConfig,
} from "../../src/core/llm/index.js";

try {
  loadLlmCallConfig({
    apiKey: "",
    baseUrl: "https://llm.example.com/v1",
    model: "example-model",
  });
} catch (error) {
  if (error instanceof LlmConfigurationError) {
    console.error("配置错误：", error.message);
  } else {
    throw error;
  }
}
```

示例会输出配置缺少密钥的提示。`LlmProviderError` 还提供 `status` 与 `retryable`，可用于判断网络或服务端错误。
