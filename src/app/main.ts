#!/usr/bin/env node

import { CLI_HELP } from "./config.js";
import {
  handleConfigCommand,
  runOnce,
} from "./cli/index.js";
import { resolveAppConfig } from "./config/index.js";
import { runInteractiveChat } from "./tui/index.js";

function loadEnvFile(): void {
  try {
    process.loadEnvFile(".env");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    if (code !== "ENOENT") {
      throw error;
    }
  }
}

async function main(): Promise<void> {
  loadEnvFile();
  const argv = process.argv.slice(2);

  if (handleConfigCommand(argv)) {
    return;
  }

  const { config } = resolveAppConfig(argv, {
    env: process.env,
    colorSupported: process.stdout.isTTY === true,
  });

  if (config.mode === "help") {
    console.log(CLI_HELP);
    return;
  }

  if (config.mode === "once") {
    await runOnce(config);
    return;
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("交互模式需要 TTY。单次执行请直接传入问题文本。");
  }

  await runInteractiveChat(config);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
