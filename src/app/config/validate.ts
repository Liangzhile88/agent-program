import type {
  DshConfigDocument,
  DshLlmConfig,
  DshOutputConfig,
  DshScopeConfig,
  DshWebFetchConfig,
  DshWebSearchConfig,
} from "./types.js";

function object(
  value: unknown,
  path: string,
): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${path} 必须是对象。`);
  }

  return value as Record<string, unknown>;
}

function optionalString(
  value: unknown,
  path: string,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error(`${path} 必须是字符串。`);
  }

  return value;
}

function optionalBoolean(
  value: unknown,
  path: string,
): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw new Error(`${path} 必须是布尔值。`);
  }

  return value;
}

function optionalNumber(
  value: unknown,
  path: string,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${path} 必须是数字。`);
  }

  return value;
}

function optionalStringArray(
  value: unknown,
  path: string,
): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (
    !Array.isArray(value) ||
    !value.every((item) => typeof item === "string")
  ) {
    throw new Error(`${path} 必须是字符串数组。`);
  }

  return value.map((item) => item.trim()).filter((item) => item.length > 0);
}

function parseLlm(value: unknown): DshLlmConfig | undefined {
  if (value === undefined) {
    return undefined;
  }

  const llm = object(value, "llm");
  const provider = optionalString(llm.provider, "llm.provider");
  const model = optionalString(llm.model, "llm.model");
  const systemPrompt = optionalString(llm.systemPrompt, "llm.systemPrompt");
  const temperature = optionalNumber(llm.temperature, "llm.temperature");
  const maxOutputTokens = optionalNumber(
    llm.maxOutputTokens,
    "llm.maxOutputTokens",
  );

  if (
    provider !== undefined &&
    provider !== "deepseek" &&
    provider !== "seed"
  ) {
    throw new Error("llm.provider 必须是 deepseek 或 seed。");
  }

  return {
    ...(provider === undefined ? {} : { provider }),
    ...(model === undefined ? {} : { model }),
    ...(systemPrompt === undefined ? {} : { systemPrompt }),
    ...(temperature === undefined ? {} : { temperature }),
    ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
  };
}

function parseWebSearch(value: unknown): DshWebSearchConfig | undefined {
  if (value === undefined) {
    return undefined;
  }

  const config = object(value, "webSearch");
  const enabled = optionalBoolean(config.enabled, "webSearch.enabled");
  const provider = optionalString(config.provider, "webSearch.provider");
  const fallbackProviders = optionalStringArray(
    config.fallbackProviders,
    "webSearch.fallbackProviders",
  );
  const defaultLimit = optionalNumber(
    config.defaultLimit,
    "webSearch.defaultLimit",
  );
  const maxLimit = optionalNumber(config.maxLimit, "webSearch.maxLimit");
  return {
    ...(enabled === undefined ? {} : { enabled }),
    ...(provider === undefined ? {} : { provider }),
    ...(fallbackProviders === undefined ? {} : { fallbackProviders }),
    ...(defaultLimit === undefined ? {} : { defaultLimit }),
    ...(maxLimit === undefined ? {} : { maxLimit }),
  };
}

function parseWebFetch(value: unknown): DshWebFetchConfig | undefined {
  if (value === undefined) {
    return undefined;
  }

  const config = object(value, "webFetch");
  const enabled = optionalBoolean(config.enabled, "webFetch.enabled");
  const provider = optionalString(config.provider, "webFetch.provider");
  const fallbackProviders = optionalStringArray(
    config.fallbackProviders,
    "webFetch.fallbackProviders",
  );
  const maxChars = optionalNumber(config.maxChars, "webFetch.maxChars");
  return {
    ...(enabled === undefined ? {} : { enabled }),
    ...(provider === undefined ? {} : { provider }),
    ...(fallbackProviders === undefined ? {} : { fallbackProviders }),
    ...(maxChars === undefined ? {} : { maxChars }),
  };
}

function parseScope(value: unknown): DshScopeConfig | undefined {
  if (value === undefined) {
    return undefined;
  }

  const scope = object(value, "scope");
  const allowedDomains = optionalStringArray(
    scope.allowedDomains,
    "scope.allowedDomains",
  );
  const blockedDomains = optionalStringArray(
    scope.blockedDomains,
    "scope.blockedDomains",
  );
  const maxSources = optionalNumber(scope.maxSources, "scope.maxSources");
  const maxCandidateUrls = optionalNumber(
    scope.maxCandidateUrls,
    "scope.maxCandidateUrls",
  );
  const maxToolCalls = optionalNumber(
    scope.maxToolCalls,
    "scope.maxToolCalls",
  );
  const maxSteps = optionalNumber(scope.maxSteps, "scope.maxSteps");
  const maxTokens = optionalNumber(scope.maxTokens, "scope.maxTokens");
  const finalizationReserveTokens = optionalNumber(
    scope.finalizationReserveTokens,
    "scope.finalizationReserveTokens",
  );
  return {
    ...(allowedDomains === undefined ? {} : { allowedDomains }),
    ...(blockedDomains === undefined ? {} : { blockedDomains }),
    ...(maxSources === undefined ? {} : { maxSources }),
    ...(maxCandidateUrls === undefined ? {} : { maxCandidateUrls }),
    ...(maxToolCalls === undefined ? {} : { maxToolCalls }),
    ...(maxSteps === undefined ? {} : { maxSteps }),
    ...(maxTokens === undefined ? {} : { maxTokens }),
    ...(finalizationReserveTokens === undefined
      ? {}
      : { finalizationReserveTokens }),
  };
}

function parseOutput(value: unknown): DshOutputConfig | undefined {
  if (value === undefined) {
    return undefined;
  }

  const output = object(value, "output");
  const color = optionalBoolean(output.color, "output.color");
  return {
    ...(color === undefined ? {} : { color }),
  };
}

function legacyDocument(value: Record<string, unknown>): DshConfigDocument {
  const provider = optionalString(value.provider, "provider");

  if (
    provider !== undefined &&
    provider !== "deepseek" &&
    provider !== "seed"
  ) {
    throw new Error("配置文件中的 provider 必须是 deepseek 或 seed。");
  }

  return {
    version: 1,
    llm: {
      ...(provider === undefined ? {} : { provider }),
      ...(optionalString(value.model, "model") === undefined
        ? {}
        : { model: String(value.model) }),
      ...(optionalString(value.systemPrompt, "systemPrompt") === undefined
        ? {}
        : { systemPrompt: String(value.systemPrompt) }),
      ...(optionalNumber(value.temperature, "temperature") === undefined
        ? {}
        : { temperature: Number(value.temperature) }),
      ...(optionalNumber(
        value.maxOutputTokens,
        "maxOutputTokens",
      ) === undefined
        ? {}
        : { maxOutputTokens: Number(value.maxOutputTokens) }),
    },
    webSearch: {
      ...(optionalBoolean(value.webSearch, "webSearch") === undefined
        ? {}
        : { enabled: Boolean(value.webSearch) }),
    },
    webFetch: {
      ...(optionalBoolean(value.webFetch, "webFetch") === undefined
        ? {}
        : { enabled: Boolean(value.webFetch) }),
    },
  };
}

export function normalizeConfigDocument(value: unknown): DshConfigDocument {
  const root = object(value, "配置根节点");

  const hasLegacyFlatFields =
    root.provider !== undefined ||
    root.model !== undefined ||
    root.systemPrompt !== undefined ||
    root.temperature !== undefined ||
    root.maxOutputTokens !== undefined ||
    (root.webSearch !== undefined &&
      typeof root.webSearch !== "object") ||
    (root.webFetch !== undefined && typeof root.webFetch !== "object");

  if (root.llm === undefined && hasLegacyFlatFields) {
    return normalizeConfigDocument(legacyDocument(root));
  }

  const version = optionalNumber(root.version, "version");
  const llm = parseLlm(root.llm);
  const webSearch = parseWebSearch(root.webSearch);
  const webFetch = parseWebFetch(root.webFetch);
  const scope = parseScope(root.scope);
  const output = parseOutput(root.output);
  return {
    version: version ?? 1,
    ...(llm === undefined ? {} : { llm }),
    ...(webSearch === undefined ? {} : { webSearch }),
    ...(webFetch === undefined ? {} : { webFetch }),
    ...(scope === undefined ? {} : { scope }),
    ...(output === undefined ? {} : { output }),
  };
}
