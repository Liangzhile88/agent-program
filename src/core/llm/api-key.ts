import { LlmConfigurationError } from "./error.js";

export function resolveLlmApiKey(
  explicitValue: string | undefined = process.env.LLM_API_KEY,
): string {
  const value = explicitValue?.trim();

  if (value === undefined || value.length === 0) {
    throw new LlmConfigurationError(
      "缺少 LLM_API_KEY，请在环境中配置模型服务密钥。",
    );
  }

  return value;
}
