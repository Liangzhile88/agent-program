# content

适用场景：规范化消息内容，或安全地拼接流式文本。

```ts
import {
  appendTextContent,
  normalizeMessageContent,
} from "../../src/core/llm/content.js";

const content = normalizeMessageContent("  简洁回答  ");
const streamed = appendTextContent(content, "完成。");

console.log(streamed);
```

输出为 `简洁回答完成。`。空白消息会抛出 `LlmConfigurationError`，流式文本拼接不会自动裁剪空白。
