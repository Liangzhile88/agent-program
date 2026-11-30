# brand

适用场景：在类型层面区分 Provider ID 和模型 ID，避免普通字符串被混用。

```ts
import {
  asLlmModelId,
  asLlmProviderId,
} from "../../src/core/llm/brand.js";

const providerId = asLlmProviderId(" deepseek ");
const modelId = asLlmModelId("deepseek-flash");

console.log(providerId, modelId);
```

品牌 ID 会去除首尾空白。空 ID 会抛出 `LlmConfigurationError`，用于阻止错误配置进入调用链。
