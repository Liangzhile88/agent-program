import {
  asLlmModelId,
  asLlmProviderId,
  type LlmModelId,
  type LlmProviderId,
} from "./brand.js";

export interface LlmAttribution {
  readonly providerId: LlmProviderId;
  readonly model: LlmModelId;
}

export function createLlmAttribution(
  providerId: string,
  model: string,
): LlmAttribution {
  return {
    providerId: asLlmProviderId(providerId),
    model: asLlmModelId(model),
  };
}

export function formatLlmAttribution(attribution: LlmAttribution): string {
  return `${attribution.providerId}/${attribution.model}`;
}
