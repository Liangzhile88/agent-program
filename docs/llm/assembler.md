# assembler

适用场景：统一组装 system prompt、历史消息和当前用户输入。

```ts
import { assembleLlmRequest } from "../../src/core/llm/assembler.js";

const request = assembleLlmRequest({
  model: "deepseek-flash",
  systemPrompt: "简洁回答",
  history: [{ role: "assistant", content: "上一轮回答" }],
  input: "继续解释",
  temperature: 0.3,
});

console.log(request.messages);
```

消息顺序为 system、历史消息、当前 user 消息。模型、温度、工具和最大输出长度会一起进入 `LlmRequest`。
