import { describe, expect, it } from "vitest";

import { parseAppConfig } from "../../src/app/config.js";
import { loadAppConfigFile } from "../../src/app/config-file.js";

describe("dsh config file", () => {
  it("loads config values and applies them to prompt mode", () => {
    const loaded = loadAppConfigFile([
      "prompt",
      "整理官方公告",
      "--config",
      "tests/fixtures/dsh-config.json",
    ]);
    const config = parseAppConfig(loaded.args, {}, false, loaded.config);

    expect(config).toMatchObject({
      mode: "once",
      prompt: "整理官方公告",
      provider: "seed",
      model: "seed-endpoint",
      systemPrompt: "只输出简洁答案。",
      temperature: 0.2,
      maxOutputTokens: 500,
    });
  });

  it("accepts --config=path syntax", () => {
    const loaded = loadAppConfigFile([
      "--config=tests/fixtures/dsh-config.json",
    ]);

    expect(loaded.args).toEqual([]);
    expect(loaded.config.provider).toBe("seed");
  });
});
