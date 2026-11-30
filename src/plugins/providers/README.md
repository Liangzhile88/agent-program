# Providers

当前内置 DeepSeek 与豆包 Seed 适配器，二者共享 Chat Completions 请求、错误处理和 SSE 解析。

```ts
import {
  createDeepSeekProvider,
  createSeedProvider,
} from "./index.js";

const deepseek = createDeepSeekProvider();
const seed = createSeedProvider();

const result = await deepseek.complete({
  messages: [{ role: "user", content: "你好" }],
});
```

## DeepSeek

| 变量 | 必填 | 默认值 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | 是 | 回退到 `LLM_API_KEY` |
| `DEEPSEEK_MODEL` | 否 | `deepseek-flash` |
| `DEEPSEEK_BASE_URL` | 否 | `https://api.deepseek.com` |
| `DEEPSEEK_TIMEOUT_MS` | 否 | `60000` |

## 豆包 Seed

| 变量 | 必填 | 默认值 |
| --- | --- | --- |
| `DOUBAO_API_KEY` | 是 | 回退到 `LLM_API_KEY` |
| `DOUBAO_MODEL` | 是 | 无，也可由请求的 `model` 传入 |
| `DOUBAO_BASE_URL` | 否 | `https://ark.cn-beijing.volces.com/api/v3` |
| `DOUBAO_TIMEOUT_MS` | 否 | `60000` |

`DOUBAO_MODEL` 可以是火山方舟支持的 Seed 模型名称或推理接入点 ID。

两个适配器都支持：

- 非流式 `complete()`
- 流式 SSE `stream()`
- 工具定义 `tools`
- 模型返回的 `tool_calls`
- 历史工具调用和 `tool_call_id` 映射
- 可重试 HTTP 状态和超时错误

接口协议参考：[火山方舟对话（Chat）API](https://www.volcengine.com/docs/82379/1494384)。
