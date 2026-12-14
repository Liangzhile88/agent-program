import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  loadLayeredConfig,
  resolveAppConfig,
} from "../../src/app/config/index.js";

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

describe("layered .dsh config", () => {
  it("uses project config over environment and user config", () => {
    const root = mkdtempSync(join(tmpdir(), "agent-config-"));
    const home = join(root, "home");
    const cwd = join(root, "project");
    mkdirSync(join(home, ".dsh"), { recursive: true });
    mkdirSync(join(cwd, ".dsh"), { recursive: true });
    writeJson(join(home, ".dsh", "config.json"), {
      llm: { model: "user-model" },
      webFetch: { enabled: false },
    });
    writeJson(join(cwd, ".dsh", "config.json"), {
      llm: { provider: "deepseek", model: "project-model" },
      webSearch: { enabled: false },
      scope: { maxSources: 30, maxCandidateUrls: 70 },
    });

    try {
      const resolved = resolveAppConfig([], {
        cwd,
        home,
        env: {
          CHAT_PROVIDER: "deepseek",
          DEEPSEEK_MODEL: "env-model",
          WEB_SEARCH_ENABLED: "true",
          WEB_FETCH_ENABLED: "true",
        },
        colorSupported: false,
      });

      expect(resolved.config.model).toBe("project-model");
      expect(resolved.config.webSearch).toBe(false);
      expect(resolved.config.webFetch).toBe(true);
      expect(resolved.config.maxSources).toBe(30);
      expect(resolved.config.maxCandidateUrls).toBe(70);
      expect(resolved.sources["llm.model"]).toBe("project");
      expect(resolved.sources["webFetch.enabled"]).toBe("environment");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("lets CLI flags override every file layer", () => {
    const root = mkdtempSync(join(tmpdir(), "agent-config-"));
    const cwd = join(root, "project");
    mkdirSync(join(cwd, ".dsh"), { recursive: true });
    writeJson(join(cwd, ".dsh", "config.json"), {
      llm: { model: "project-model" },
      webSearch: { enabled: false },
    });

    try {
      const resolved = resolveAppConfig(
        ["--web-search", "--model", "cli-model"],
        { cwd, home: join(root, "home"), env: {}, colorSupported: false },
      );

      expect(resolved.config.model).toBe("cli-model");
      expect(resolved.config.webSearch).toBe(true);
      expect(resolved.sources["llm.model"]).toBe("cli");
      expect(resolved.sources["webSearch.enabled"]).toBe("cli");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("loads an explicit config above project config", () => {
    const root = mkdtempSync(join(tmpdir(), "agent-config-"));
    const cwd = join(root, "project");
    mkdirSync(join(cwd, ".dsh"), { recursive: true });
    writeJson(join(cwd, ".dsh", "config.json"), {
      webFetch: { enabled: true, maxChars: 1000 },
    });
    writeJson(join(cwd, "custom.json"), {
      webFetch: { enabled: false },
    });

    try {
      const loaded = loadLayeredConfig(
        ["--config", "custom.json"],
        { cwd, home: join(root, "home"), env: {} },
      );

      expect(loaded.fileConfig.webFetch).toBe(false);
      expect(loaded.fileConfig.webFetchMaxChars).toBe(1000);
      expect(loaded.sources["webFetch.enabled"]).toBe("explicit");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("flattens ordered fallback providers from the config file", () => {
    const root = mkdtempSync(join(tmpdir(), "agent-config-"));
    const cwd = join(root, "project");
    mkdirSync(join(cwd, ".dsh"), { recursive: true });
    writeJson(join(cwd, ".dsh", "config.json"), {
      webSearch: {
        provider: "serper",
        fallbackProviders: ["deepseek", "tavily"],
      },
      webFetch: {
        provider: "tavily",
        fallbackProviders: ["deepseek"],
      },
    });

    try {
      const loaded = loadLayeredConfig([], {
        cwd,
        home: join(root, "home"),
        env: {},
      });

      expect(loaded.fileConfig.webSearchProvider).toBe("serper");
      expect(loaded.fileConfig.webSearchFallbackProviders).toEqual([
        "deepseek",
        "tavily",
      ]);
      expect(loaded.fileConfig.webFetchProvider).toBe("tavily");
      expect(loaded.fileConfig.webFetchFallbackProviders).toEqual([
        "deepseek",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
