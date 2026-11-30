# types

适用场景：实现新的模型提供方，或为上层代码声明只依赖 LLM 公共契约的组件。

```ts
import type { LlmProvider } from "../../src/core/llm/types.js";

const echoProvider: LlmProvider = {
  complete: async ({ messages }) => ({
    model: "echo",
    content: messages.at(-1)?.content ?? "",
    finishReason: "stop",
  }),
};

const result = await echoProvider.complete({
  messages: [{ role: "user", content: "你好" }],
});
```

结果是 `content` 为“你好”的 `LlmResult`。`types.ts` 只提供类型，不包含网络请求或运行时实现。
