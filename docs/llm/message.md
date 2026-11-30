# message

适用场景：调用模型前构造角色明确、内容经过规范化处理的对话消息。

```ts
import {
  systemMessage,
  userMessage,
} from "../../src/core/llm/message.js";

const messages = [
  systemMessage("  只输出简洁答案。  "),
  userMessage("用一句话介绍这个研究对象。"),
];

console.log(messages);
```

输出中两条消息的 `content` 已去除首尾空白，角色分别为 `system` 和 `user`。空白消息会抛出 `LlmConfigurationError`。
