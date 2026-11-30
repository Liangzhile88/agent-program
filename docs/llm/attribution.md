# attribution

适用场景：记录一次回答由哪个 Provider 和哪个模型产生。

```ts
import {
  createLlmAttribution,
  formatLlmAttribution,
} from "../../src/core/llm/attribution.js";

const attribution = createLlmAttribution(
  "deepseek",
  "deepseek-flash",
);

console.log(formatLlmAttribution(attribution));
```

输出为 `deepseek/deepseek-flash`。归属对象中的 Provider 和模型使用品牌 ID 类型，适合写入会话元数据或调试日志。
