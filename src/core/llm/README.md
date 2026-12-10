# LLM 公共接口、适配器注册与流式调用

本文档描述 `core/llm` 的公共边界和推荐扩展方式。LLM 层与具体模型厂商解耦，上层业务只依赖 `LlmProvider`，不直接依赖某个 SDK、HTTP 请求格式或鉴权方式。

## 当前实现

当前代码已经提供：

- `types.ts`：消息、请求、结果和 `LlmProvider` 基础契约。
- `content.ts`：消息内容规范化和流式文本拼接。
- `brand.ts`：Provider ID 与模型 ID 的 TypeScript 品牌类型。
- `attribution.ts`：Provider 和模型归属信息。
- `adapter-failure.ts`：适配器请求、响应和流读取失败的统一归因。
- `assembler.ts`：组装 system prompt、历史和当前输入。
- `assistant-stream.ts`：累计流式回答并生成最终 `LlmResult`。
- `call-config.ts`：API Key、Base URL、模型名称和超时配置。
- `api-key.ts`：API Key 读取与校验。
- `message.ts`：system、user、assistant、tool 消息构造。
- `error.ts`：配置错误、提供方错误和通用 LLM 错误。
- `retry-policy.ts`：可重试状态判断和指数退避。

当前 `LlmProvider` 定义了非流式 `complete` 和可选流式 `stream`。内置的 DeepSeek、豆包 Seed 适配器都实现了两者。

## 公共接口

建议将以下接口作为 `core/llm` 的稳定公共 API：

```ts
export type LlmMessageRole = "system" | "user" | "assistant" | "tool";

export interface LlmToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
}

export interface LlmToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

export interface LlmMessage {
  readonly role: LlmMessageRole;
  readonly content: string;
  readonly name?: string;
  readonly toolCallId?: string;
  readonly toolCalls?: readonly LlmToolCall[];
}

export interface LlmRequest {
  readonly messages: readonly LlmMessage[];
  readonly model?: string;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly tools?: readonly LlmToolDefinition[];
}

export interface LlmResult {
  readonly model: string;
  readonly content: string;
  readonly finishReason: string | null;
  readonly toolCalls?: readonly LlmToolCall[];
}

export type LlmStreamEvent =
  | {
      readonly type: "start";
      readonly model: string;
    }
  | {
      readonly type: "text-delta";
      readonly delta: string;
    }
  | {
      readonly type: "done";
      readonly finishReason: string | null;
    };

export interface LlmProvider {
  readonly complete: (
    request: LlmRequest,
    signal?: AbortSignal,
  ) => Promise<LlmResult>;
  readonly stream?: (
    request: LlmRequest,
    signal?: AbortSignal,
  ) => AsyncIterable<LlmStreamEvent>;
}
```

上层业务只依赖这些接口。模型名称、温度、最大输出长度等请求参数由业务层传入，API Key 和 Base URL 等部署参数由 `loadLlmCallConfig()` 管理。

内置 Provider：

- `src/plugins/providers/deepseek.ts`
- `src/plugins/providers/seed.ts`

## 适配器注册

适配器注册表负责把稳定的 provider 名称映射到具体实现。业务层通过名称获取适配器，不直接 `new` 某个厂商客户端。

### 注册表接口

建议新增 `provider-registry.ts`：

```ts
import { LlmConfigurationError } from "./error.js";
import type { LlmProvider } from "./types.js";

const providers = new Map<string, LlmProvider>();

export function registerLlmProvider(provider: LlmProvider): void {
  const id = provider.id.trim();

  if (id.length === 0) {
    throw new LlmConfigurationError("LLM provider id 不能为空。");
  }

  if (providers.has(id)) {
    throw new LlmConfigurationError(`LLM provider 已注册：${id}`);
  }

  providers.set(id, provider);
}

export function getLlmProvider(id: string): LlmProvider {
  const provider = providers.get(id);

  if (provider === undefined) {
    throw new LlmConfigurationError(`未知 LLM provider：${id}`);
  }

  return provider;
}

export function listLlmProviderIds(): string[] {
  return [...providers.keys()].sort();
}
```

如果插件需要支持热更新或测试覆盖，可将注册表改为实例，而不是使用模块级 `Map`：

```ts
export class LlmProviderRegistry {
  readonly #providers = new Map<string, LlmProvider>();

  register(provider: LlmProvider): void {
    // 实现校验和注册
  }

  get(id: string): LlmProvider {
    // 实现查找
  }
}
```

应用入口只负责注册一次适配器：

```ts
import { registerLlmProvider } from "./core/llm/provider-registry.js";
import { createExampleProvider } from "./core/llm/adapters/example.js";

registerLlmProvider(
  createExampleProvider({
    apiKey: process.env.LLM_API_KEY ?? "",
    baseUrl: process.env.LLM_BASE_URL ?? "",
  }),
);
```

## 流式调用

`stream` 返回 `AsyncIterable`，调用方使用 `for await...of` 逐块消费。适配器负责把厂商返回的 SSE、JSONL 或其他流格式转换成统一的 `LlmStreamEvent`。

### 适配器实现示例

下面的示例只展示接口形状，不包含具体厂商协议：

```ts
import type {
  LlmProvider,
  LlmRequest,
  LlmResult,
  LlmStreamEvent,
} from "../types.js";

export function createExampleProvider(config: {
  readonly apiKey: string;
  readonly baseUrl: string;
}): LlmProvider {
  return {
    id: "example",

    async complete(request: LlmRequest): Promise<LlmResult> {
      const chunks: string[] = [];

      for await (const event of this.stream(request)) {
        if (event.type === "text-delta") {
          chunks.push(event.delta);
        }
      }

      return {
        model: request.model ?? "example-model",
        content: chunks.join(""),
        finishReason: "stop",
      };
    },

    async *stream(
      request: LlmRequest,
      signal?: AbortSignal,
    ): AsyncIterable<LlmStreamEvent> {
      signal?.throwIfAborted();

      const model = request.model ?? "example-model";
      yield { type: "start", model };

      // 在这里把厂商流式响应转换为 text-delta 事件。
      yield { type: "text-delta", delta: "示例" };
      yield { type: "text-delta", delta: "流式输出" };

      yield {
        type: "usage",
        inputTokens: null,
        outputTokens: null,
      };
      yield { type: "done", finishReason: "stop" };
    },
  };
}
```

注意：上面的 `complete` 通过 `this.stream()` 复用流式逻辑。若使用独立函数或对象方法，应避免依赖不稳定的 `this` 绑定。

### 消费流式结果

```ts
import { getLlmProvider } from "./core/llm/provider-registry.js";
import { userMessage } from "./core/llm/message.js";

const provider = getLlmProvider("example");
const controller = new AbortController();

try {
  for await (const event of provider.stream(
    {
      model: process.env.LLM_MODEL,
      messages: [userMessage("请概括这段研究资料。")],
    },
    controller.signal,
  )) {
    switch (event.type) {
      case "start":
        console.log(`模型：${event.model}`);
        break;
      case "text-delta":
        process.stdout.write(event.delta);
        break;
      case "usage":
        console.log("\nToken 使用量", event.inputTokens, event.outputTokens);
        break;
      case "done":
        console.log("\n结束原因", event.finishReason);
        break;
    }
  }
} catch (error) {
  if (controller.signal.aborted) {
    console.log("流式调用已取消。");
  } else {
    throw error;
  }
}
```

## 错误、取消与重试

- 适配器内部错误统一包装为 `LlmProviderError`，并设置 `status` 与 `retryable`。
- 网络超时、`408`、`409`、`429` 和 `5xx` 可以按 `isRetryableStatus()` 判断后重试。
- 流式调用一旦向调用方输出过 `text-delta`，不应在自动重试后从头拼接内容，否则会产生重复文本。
- 调用方通过 `AbortSignal` 取消请求；适配器必须把信号传给底层网络请求。
- 非流式和流式调用都必须支持取消；`LlmResult.usage` 可选返回输入、输出和总 Token 数。
- 适配器停止发送事件前，应尽量发送 `done` 或抛出可识别的错误。

## 内部文件依赖图

箭头从依赖方指向被依赖方。实线表示运行时导入或包含运行时值的重导出，虚线表示纯类型依赖。同一对文件同时存在运行时和类型关系时，合并为实线。

### 当前实现

```mermaid
graph TD
  Index["index.ts<br/>公共入口与统一导出"]
  Types["types.ts<br/>消息、请求与 Provider 契约"]
  Error["error.ts<br/>配置与提供方错误"]
  Content["content.ts<br/>内容规范化"]
  Brand["brand.ts<br/>品牌 ID 类型"]
  Attribution["attribution.ts<br/>Provider/模型归属"]
  AdapterFailure["adapter-failure.ts<br/>失败归一化"]
  Assembler["assembler.ts<br/>请求组装"]
  AssistantStream["assistant-stream.ts<br/>流式结果聚合"]
  Message["message.ts<br/>消息构造"]
  ApiKey["api-key.ts<br/>密钥校验"]
  CallConfig["call-config.ts<br/>调用配置"]
  Retry["retry-policy.ts<br/>重试与退避策略"]

  Index -->|"运行时重导出"| Error
  Index -->|"运行时重导出"| Content
  Index -->|"运行时重导出"| Brand
  Index -->|"运行时重导出"| Attribution
  Index -->|"运行时重导出"| AdapterFailure
  Index -->|"运行时重导出"| Assembler
  Index -->|"运行时重导出"| AssistantStream
  Index -->|"运行时重导出"| Message
  Index -->|"运行时重导出"| ApiKey
  Index -->|"重导出，含类型"| CallConfig
  Index -->|"重导出，含类型"| Retry
  Index -.->|"类型重导出"| Types

  Content -->|"运行时导入"| Error
  Brand -->|"运行时导入"| Error
  Attribution -->|"运行时导入"| Brand
  AdapterFailure -->|"运行时导入"| Error
  Message -->|"运行时导入"| Content
  Message -.->|"类型导入"| Types
  Assembler -->|"运行时导入"| Message
  Assembler -.->|"类型导入"| Types
  AssistantStream -->|"运行时导入"| Content
  AssistantStream -.->|"类型导入"| Types
  ApiKey -->|"运行时导入"| Error
  CallConfig -->|"运行时导入"| ApiKey
  CallConfig -->|"运行时导入"| Error
```

`types.ts` 只声明类型，不提供运行时函数。`index.ts` 中的重导出表示调用方可以从公共入口获取接口或函数，不代表 `index.ts` 直接调用这些模块。

### 各文件职责

| 文件 | 职责与主要接口 |
| --- | --- |
| `index.ts` | 汇总公共 API，统一导出所有稳定模块；不承载业务逻辑 |
| `types.ts` | 声明 `LlmMessage`、`LlmRequest`、`LlmResult`、`LlmProvider` 等稳定契约 |
| `error.ts` | 提供 `LlmError`、`LlmConfigurationError` 和 `LlmProviderError` |
| `content.ts` | 规范化消息内容并拼接流式文本 |
| `brand.ts` | 提供 Provider ID 和模型 ID 的品牌类型及构造函数 |
| `attribution.ts` | 组合 Provider 与模型归属信息 |
| `adapter-failure.ts` | 将请求、响应和流读取异常归一化为 Provider 错误 |
| `assembler.ts` | 组装 system prompt、历史消息和当前用户输入 |
| `assistant-stream.ts` | 累计流式事件，生成最终回答和结束原因 |
| `message.ts` | 构造并规范化 system、user、assistant、tool 消息 |
| `api-key.ts` | 从显式参数或环境变量读取 API Key，并拒绝空值 |
| `call-config.ts` | 校验 Base URL，合并 API Key、模型名称和超时配置 |
| `retry-policy.ts` | 定义默认重试策略、计算指数退避时间、判断可重试状态 |

新增文件后，应继续维持以下规则：

- `types.ts` 不导入其他内部模块，避免形成循环依赖。
- `error.ts` 不依赖业务模块，只定义可复用错误。
- `content.ts` 和 `brand.ts` 只依赖 `error.ts`。
- `attribution.ts` 只依赖 `brand.ts`。
- `adapter-failure.ts` 只依赖 `error.ts`。
- `message.ts` 依赖 `content.ts` 和消息类型。
- `assembler.ts` 依赖 `message.ts` 和请求类型。
- `assistant-stream.ts` 依赖 `content.ts` 和流式事件类型。
- `call-config.ts` 可以依赖 `api-key.ts` 和 `error.ts`，但不能依赖具体适配器。
- 具体适配器只依赖 `types.ts`；如果确实需要配置，优先接收构造参数，不直接读取全局环境。
- `index.ts` 作为聚合出口，不承载注册、网络请求或业务逻辑。
- 上层 `tools` 通过 `index.ts` 或明确的基础模块导入，不跨层引用适配器内部文件。

## 推荐文件结构

```text
src/core/llm/
├── adapter-failure.ts
├── api-key.ts
├── assembler.ts
├── assistant-stream.ts
├── attribution.ts
├── brand.ts
├── call-config.ts
├── content.ts
├── error.ts
├── index.ts
├── message.ts
├── retry-policy.ts
├── types.ts
└── README.md
```

接入新模型服务时，只新增适配器和注册调用，不修改研究计划、证据、时间线或报告模块。
