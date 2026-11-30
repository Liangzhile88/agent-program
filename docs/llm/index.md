# LLM 公共入口

适用场景：业务代码需要构造消息、读取调用配置或访问公共 LLM 类型时，优先从 `core/llm/index.ts` 导入，避免依赖内部文件。

```ts
import {
  loadLlmCallConfig,
  userMessage,
} from "../../src/core/llm/index.js";

const config = loadLlmCallConfig({
  apiKey: "test-key",
  baseUrl: "https://llm.example.com/v1",
  model: "example-model",
});

console.log(config.model, userMessage("概括这段研究资料"));
```

输出中的模型名为 `example-model`，消息角色为 `user`。公共入口适合稳定业务调用；需要实现新适配器时，再直接引用对应的基础模块。

## 模块文档

- [types.md](types.md)：消息、请求、结果与 Provider 契约
- [content.md](content.md)：内容规范化与流式文本拼接
- [brand.md](brand.md)：Provider ID 与模型 ID 品牌类型
- [attribution.md](attribution.md)：Provider 与模型归属
- [adapter-failure.md](adapter-failure.md)：适配器异常归一化
- [assembler.md](assembler.md)：组装完整的 LLM 请求
- [assistant-stream.md](assistant-stream.md)：累计流式回答
- [message.md](message.md)：构造对话消息
- [api-key.md](api-key.md)：读取和校验密钥
- [call-config.md](call-config.md)：构建模型调用配置
- [error.md](error.md)：识别配置与提供方错误
- [retry-policy.md](retry-policy.md)：判断重试和处理退避时间
- [tool-use.md](tool-use.md)：应用调用工具后交给 LLM 处理
