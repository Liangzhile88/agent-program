# assistant-stream

适用场景：消费流式事件，同时累计最终回答和结束原因。

```ts
import { AssistantStreamAccumulator } from "../../src/core/llm/assistant-stream.js";

const accumulator = new AssistantStreamAccumulator("fallback-model");
accumulator.push({ type: "start", model: "deepseek-flash" });
accumulator.push({ type: "text-delta", delta: "你" });
accumulator.push({ type: "text-delta", delta: "好" });
accumulator.push({ type: "done", finishReason: "stop" });

console.log(accumulator.result());
```

最终结果的 `content` 为 `你好`，并包含实际模型和 `finishReason`。`collectAssistantStream()` 可直接把整个异步事件流转换为 `LlmResult`。
