import { describe, expect, it } from "vitest";

import {
  ToolInputValidationError,
  validateToolArguments,
} from "../../src/core/tools/index.js";

const schema = {
  type: "object",
  properties: {
    query: { type: "string", minLength: 1 },
    limit: { type: "integer", minimum: 1, maximum: 20 },
  },
  required: ["query"],
  additionalProperties: false,
} as const;

describe("validateToolArguments", () => {
  it("accepts valid tool arguments", () => {
    expect(() =>
      validateToolArguments(schema, { query: "网络梗", limit: 5 }),
    ).not.toThrow();
  });

  it("rejects missing fields and invalid values", () => {
    expect(() => validateToolArguments(schema, {})).toThrow(
      ToolInputValidationError,
    );
    expect(() =>
      validateToolArguments(schema, { query: "test", limit: 0 }),
    ).toThrow("limit");
    expect(() =>
      validateToolArguments(schema, { query: 1 }),
    ).toThrow("query");
  });

  it("rejects additional properties when the schema closes the object", () => {
    expect(() =>
      validateToolArguments(schema, {
        query: "test",
        unexpected: true,
      }),
    ).toThrow("unexpected");
  });

  it("does not treat prototype keys as declared properties", () => {
    expect(() =>
      validateToolArguments(schema, {
        query: "test",
        constructor: "not allowed",
      }),
    ).toThrow("constructor");

    expect(() =>
      validateToolArguments(
        {
          type: "object",
          properties: {},
          required: ["constructor"],
          additionalProperties: false,
        },
        {},
      ),
    ).toThrow("constructor");
  });
});
