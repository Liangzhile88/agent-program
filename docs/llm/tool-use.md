# Tool 使用场景

适用场景：应用先调用公开网页检索工具，再把可核验的工具结果交给 LLM 生成回答。

```ts
import {
  systemMessage,
  toolMessage,
  userMessage,
  type LlmProvider,
} from "../../src/core/llm/index.js";

async function searchPublicWeb(query: string) {
  return [
    {
      title: "公开来源示例",
      url: "https://example.com/source",
      snippet: `与“${query}”相关的公开资料摘要。`,
    },
  ];
}

async function answerWithEvidence(
  provider: LlmProvider,
  question: string,
): Promise<string> {
  const sources = await searchPublicWeb(question);
  const result = await provider.complete({
    model: "example-model",
    messages: [
      systemMessage("只根据工具结果回答，不要补充未知信息。"),
      userMessage("根据公开来源概括已知事实，并指出不确定性。"),
      toolMessage(JSON.stringify(sources)),
    ],
  });

  return result.content;
}
```

调用 `answerWithEvidence(provider, question)` 后，工具返回公开来源，LLM 根据该来源生成带边界说明的回答。这个例子由应用显式调用工具；模型自主选择工具的场景应交给 `core/agent-loop`。
