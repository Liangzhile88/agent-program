# adapter-failure

适用场景：把 Provider 适配器中的超时、网络或流读取异常统一转换为可重试错误。

```ts
import { toAdapterFailure } from "../../src/core/llm/adapter-failure.js";

const timeout = new Error("request timeout");
timeout.name = "TimeoutError";

const failure = toAdapterFailure(timeout, {
  label: "DeepSeek",
  stage: "request",
});

console.log(failure.retryable);
```

输出为 `true`。已经是 `LlmProviderError` 的异常会原样返回，避免重复包装。
