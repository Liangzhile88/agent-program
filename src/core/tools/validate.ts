export class ToolInputValidationError extends Error {
  readonly path: string;

  constructor(path: string, message: string) {
    super(path.length === 0 ? message : `${path}: ${message}`);
    this.name = "ToolInputValidationError";
    this.path = path;
  }
}

function valueType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function matchesType(value: unknown, type: string): boolean {
  switch (type) {
    case "object":
      return value !== null && typeof value === "object" && !Array.isArray(value);
    case "array":
      return Array.isArray(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "string":
    case "boolean":
      return typeof value === type;
    case "null":
      return value === null;
    default:
      return true;
  }
}

function childPath(parent: string, key: string | number): string {
  return parent.length === 0 ? String(key) : `${parent}.${key}`;
}

function validateValue(
  value: unknown,
  schema: Readonly<Record<string, unknown>>,
  path: string,
): void {
  const expectedType = schema.type;

  if (typeof expectedType === "string" && !matchesType(value, expectedType)) {
    throw new ToolInputValidationError(
      path,
      `期望 ${expectedType}，实际为 ${valueType(value)}`,
    );
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    throw new ToolInputValidationError(path, "值不在允许的枚举范围内");
  }

  const oneOf = schema.oneOf;
  if (Array.isArray(oneOf)) {
    const matches = oneOf.filter((candidate) => {
      if (
        candidate === null ||
        typeof candidate !== "object" ||
        Array.isArray(candidate)
      ) {
        return false;
      }
      try {
        validateValue(
          value,
          candidate as Readonly<Record<string, unknown>>,
          path,
        );
        return true;
      } catch {
        return false;
      }
    });
    if (matches.length !== 1) {
      throw new ToolInputValidationError(path, "必须且只能匹配一种结构");
    }
  }

  const anyOf = schema.anyOf;
  if (Array.isArray(anyOf)) {
    const matches = anyOf.some((candidate) => {
      if (
        candidate === null ||
        typeof candidate !== "object" ||
        Array.isArray(candidate)
      ) {
        return false;
      }
      try {
        validateValue(
          value,
          candidate as Readonly<Record<string, unknown>>,
          path,
        );
        return true;
      } catch {
        return false;
      }
    });
    if (!matches) {
      throw new ToolInputValidationError(path, "不符合任一允许的结构");
    }
  }

  if (typeof value === "string") {
    const minLength = schema.minLength;
    const maxLength = schema.maxLength;
    if (typeof minLength === "number" && value.length < minLength) {
      throw new ToolInputValidationError(path, `长度不能小于 ${minLength}`);
    }
    if (typeof maxLength === "number" && value.length > maxLength) {
      throw new ToolInputValidationError(path, `长度不能大于 ${maxLength}`);
    }
    if (
      typeof schema.pattern === "string" &&
      !new RegExp(schema.pattern, "u").test(value)
    ) {
      throw new ToolInputValidationError(path, "不符合要求的文本格式");
    }
  }

  if (typeof value === "number") {
    const minimum = schema.minimum;
    const maximum = schema.maximum;
    if (typeof minimum === "number" && value < minimum) {
      throw new ToolInputValidationError(path, `不能小于 ${minimum}`);
    }
    if (typeof maximum === "number" && value > maximum) {
      throw new ToolInputValidationError(path, `不能大于 ${maximum}`);
    }
  }

  if (Array.isArray(value)) {
    const minItems = schema.minItems;
    const maxItems = schema.maxItems;
    if (typeof minItems === "number" && value.length < minItems) {
      throw new ToolInputValidationError(path, `至少需要 ${minItems} 项`);
    }
    if (typeof maxItems === "number" && value.length > maxItems) {
      throw new ToolInputValidationError(path, `最多允许 ${maxItems} 项`);
    }

    const itemSchema = schema.items;
    if (
      itemSchema !== null &&
      typeof itemSchema === "object" &&
      !Array.isArray(itemSchema)
    ) {
      value.forEach((item, index) => {
        validateValue(
          item,
          itemSchema as Readonly<Record<string, unknown>>,
          childPath(path, index),
        );
      });
    }
  }

  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const object = value as Readonly<Record<string, unknown>>;
    const required = Array.isArray(schema.required)
      ? schema.required.filter(
          (key): key is string => typeof key === "string",
        )
      : [];

    for (const key of required) {
      if (!Object.hasOwn(object, key)) {
        throw new ToolInputValidationError(
          childPath(path, key),
          "缺少必填字段",
        );
      }
    }

    const properties =
      schema.properties !== null &&
      typeof schema.properties === "object" &&
      !Array.isArray(schema.properties)
        ? (schema.properties as Readonly<Record<string, unknown>>)
        : {};

    for (const [key, propertySchema] of Object.entries(properties)) {
      if (!Object.hasOwn(object, key) || propertySchema === null) {
        continue;
      }
      if (typeof propertySchema !== "object" || Array.isArray(propertySchema)) {
        continue;
      }
      validateValue(
        object[key],
        propertySchema as Readonly<Record<string, unknown>>,
        childPath(path, key),
      );
    }

    if (schema.additionalProperties === false) {
      for (const key of Object.keys(object)) {
        if (!Object.hasOwn(properties, key)) {
          throw new ToolInputValidationError(
            childPath(path, key),
            "不允许的额外字段",
          );
        }
      }
    }
  }
}

export function validateToolArguments(
  schema: Readonly<Record<string, unknown>>,
  value: Readonly<Record<string, unknown>>,
): void {
  validateValue(value, schema, "");
}
