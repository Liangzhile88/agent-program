import type {
  ConfigSourceName,
  DshConfigDocument,
} from "./types.js";

function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function collectSources(
  value: unknown,
  prefix: string,
  source: ConfigSourceName,
  sources: Record<string, ConfigSourceName>,
): void {
  if (!isPlainObject(value)) {
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    if (child === undefined) {
      continue;
    }

    const path = prefix.length === 0 ? key : `${prefix}.${key}`;

    if (isPlainObject(child)) {
      collectSources(child, path, source, sources);
    } else {
      sources[path] = source;
    }
  }
}

export function mergeConfigLayer(
  target: DshConfigDocument,
  layer: DshConfigDocument,
  source: ConfigSourceName,
  sources: Record<string, ConfigSourceName>,
): DshConfigDocument {
  collectSources(layer, "", source, sources);
  return {
    ...target,
    ...layer,
    llm: { ...(target.llm ?? {}), ...(layer.llm ?? {}) },
    webSearch: {
      ...(target.webSearch ?? {}),
      ...(layer.webSearch ?? {}),
    },
    webFetch: {
      ...(target.webFetch ?? {}),
      ...(layer.webFetch ?? {}),
    },
    scope: {
      ...(target.scope ?? {}),
      ...(layer.scope ?? {}),
    },
    output: {
      ...(target.output ?? {}),
      ...(layer.output ?? {}),
    },
  };
}
