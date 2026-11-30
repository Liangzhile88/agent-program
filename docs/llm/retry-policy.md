# retry-policy

适用场景：模型请求遇到限流或临时服务错误时，计算是否需要重试以及等待多久。

```ts
import {
  isRetryableStatus,
  retryDelayMs,
} from "../../src/core/llm/retry-policy.js";

const status = 429;
const delayMs = isRetryableStatus(status)
  ? retryDelayMs(
      { maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 4_000 },
      2,
    )
  : 0;

console.log(delayMs);
```

输出为 `1000`，表示第二次失败后等待 1 秒。`408`、`409`、`429` 和 `5xx` 被视为可重试状态，退避时间不会超过 `maxDelayMs`。
