import type { LlmProvider } from "../core/llm/types.js";
import {
  createLlmAttribution,
  type LlmAttribution,
} from "../core/llm/attribution.js";
import {
  createDeepSeekProvider,
  createSeedProvider,
  DEFAULT_DEEPSEEK_MODEL,
} from "../plugins/providers/index.js";
import type { ProviderRuntimeConfig } from "./config.js";

export interface ProviderDiagnosticEvent {
  readonly type: "image-fallback";
  readonly status: number;
  readonly message: string;
}

export interface ActiveProvider {
  readonly id: "deepseek" | "seed";
  readonly label: string;
  readonly model: string;
  readonly attribution: LlmAttribution;
  readonly provider: LlmProvider;
}

export function createActiveProvider(
  config: ProviderRuntimeConfig,
  onDiagnostic?: (event: ProviderDiagnosticEvent) => void,
): ActiveProvider {
  const onImageFallback = (
    status: number,
    message: string,
  ): void => {
    onDiagnostic?.({ type: "image-fallback", status, message });
  };

  if (config.provider === "deepseek") {
    const model =
      config.model?.trim() ||
      process.env.DEEPSEEK_MODEL?.trim() ||
      DEFAULT_DEEPSEEK_MODEL;
    return {
      id: "deepseek",
      label: "DeepSeek",
      model,
      attribution: createLlmAttribution("deepseek", model),
      provider: createDeepSeekProvider({
        model,
        ...(onDiagnostic === undefined ? {} : { onImageFallback }),
      }),
    };
  }

  const model =
    config.model?.trim() ||
    process.env.DOUBAO_MODEL?.trim();

  if (model === undefined || model.length === 0) {
    throw new Error(
      "使用 Seed 时需要设置 DOUBAO_MODEL，或通过 --model 传入模型/接入点 ID。",
    );
  }

  return {
    id: "seed",
    label: "豆包 Seed",
    model,
    attribution: createLlmAttribution("seed", model),
    provider: createSeedProvider({
      model,
      ...(onDiagnostic === undefined ? {} : { onImageFallback }),
    }),
  };
}
