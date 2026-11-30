import { homedir } from "node:os";
import { createInterface } from "node:readline";

import {
  AgentChatSession,
  ChatSession,
} from "../chat/index.js";
import {
  type AppConfig,
  type ProviderName,
} from "../config.js";
import { createActiveProvider, type ActiveProvider } from "../providers.js";
import { buildAppSystemPrompt } from "../prompt.js";
import { createConfiguredTools } from "../tools.js";
import { formatAgentToolEvent } from "../tool-events.js";
import { createTheme, type AppTheme } from "./theme.js";

function displayPath(path: string): string {
  const home = homedir();
  return path.startsWith(home) ? `~${path.slice(home.length)}` : path;
}

function terminalWidth(): number {
  return Math.max(40, Math.min(process.stdout.columns ?? 100, 140));
}

function divider(theme: AppTheme): string {
  return theme.muted("─".repeat(terminalWidth()));
}

function printHeader(
  theme: AppTheme,
  active: ActiveProvider,
  messageCount: number,
  webSearch: boolean,
  webFetch: boolean,
): void {
  const webTools = [
    ...(webSearch ? ["web-search"] : []),
    ...(webFetch ? ["web-fetch"] : []),
  ];
  process.stdout.write(
    [
      `${theme.bold(theme.accent("dsh"))}  ${theme.muted(displayPath(process.cwd()))}`,
      `${theme.info(`${active.label}/${active.model}`)}  ${theme.success("● ready")}  ${theme.muted(`${messageCount} messages`)}${webTools.length > 0 ? `  ${theme.success(webTools.join(" "))}` : ""}`,
      divider(theme),
    ].join("\n") + "\n",
  );
}

function printHelp(theme: AppTheme): void {
  process.stdout.write(
    [
      theme.bold("交互命令"),
      `${theme.accent("/help")}      显示帮助`,
      `${theme.accent("/status")}    查看当前 Provider、模型和消息数`,
      `${theme.accent("/provider")}  查看或切换 deepseek、seed`,
      `${theme.accent("/model")}     查看或切换模型`,
      `${theme.accent("/system")}    查看或设置系统提示词`,
      `${theme.accent("/web-search")} 查看 web-search 状态`,
      `${theme.accent("/web-fetch")} 查看 web-fetch 状态`,
      `${theme.accent("/clear")}     清空屏幕和会话`,
      `${theme.accent("/quit")}      退出`,
      "",
      theme.muted("Ctrl+C 中断当前回答；空闲时再次按下退出。"),
      "",
    ].join("\n"),
  );
}

function printProviderStatus(
  theme: AppTheme,
  active: ActiveProvider,
  session: { readonly messages: readonly unknown[] },
  webSearch: boolean,
  webFetch: boolean,
): void {
  process.stdout.write(
    [
      `${theme.muted("Provider")}  ${theme.info(active.label)}`,
      `${theme.muted("Model")}     ${theme.accent(active.model)}`,
      `${theme.muted("Messages")}  ${session.messages.length}`,
      `${theme.muted("Web Search")} ${webSearch ? theme.success("on") : theme.muted("off")}`,
      `${theme.muted("Web Fetch")}  ${webFetch ? theme.success("on") : theme.muted("off")}`,
      "",
    ].join("\n"),
  );
}

function clearScreen(
  theme: AppTheme,
  active: ActiveProvider,
  session: { readonly messages: readonly unknown[] },
  webSearch: boolean,
  webFetch: boolean,
): void {
  process.stdout.write("\u001b[2J\u001b[H");
  printHeader(
    theme,
    active,
    session.messages.length,
    webSearch,
    webFetch,
  );
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function runInteractiveChat(config: AppConfig): Promise<void> {
  const theme = createTheme(config.color);
  let selectedModel = config.model;
  let active = createActiveProvider({
    provider: config.provider,
    ...(selectedModel === undefined ? {} : { model: selectedModel }),
  });
  const tools = createConfiguredTools(config);
  const systemPrompt = buildAppSystemPrompt(
    config.systemPrompt,
    config.webSearch,
    config.webFetch,
  );
  const session = config.webSearch || config.webFetch
    ? new AgentChatSession({
        provider: active.provider,
        providerLabel: active.label,
        model: active.model,
        systemPrompt,
        tools,
        maxSteps: config.maxSteps,
        temperature: config.temperature,
        ...(config.maxOutputTokens === undefined
          ? {}
          : { maxOutputTokens: config.maxOutputTokens }),
      })
    : new ChatSession({
        provider: active.provider,
        providerLabel: active.label,
        model: active.model,
        systemPrompt,
        temperature: config.temperature,
        ...(config.maxOutputTokens === undefined
          ? {}
          : { maxOutputTokens: config.maxOutputTokens }),
      });
  let activeAbort: AbortController | null = null;
  let exitRequested = false;

  printHeader(
    theme,
    active,
    session.messages.length,
    config.webSearch,
    config.webFetch,
  );
  process.stdout.write(
    `${theme.muted("输入问题开始聊天，/help 查看命令，/quit 退出。")}\n\n`,
  );

  const readline = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  readline.on("SIGINT", () => {
    if (activeAbort !== null) {
      activeAbort.abort();
      return;
    }

    exitRequested = true;
    process.stdout.write("\n");
    readline.close();
  });

  const switchProvider = (
    provider: ProviderName,
    model: string | undefined,
  ): void => {
    const next = createActiveProvider({
      provider,
      ...(model === undefined ? {} : { model }),
    });
    active = next;
    selectedModel = model;
    session.setRuntime(next.provider, next.label, next.model);
  };

  const handleCommand = async (line: string): Promise<boolean> => {
    const [command, ...argumentParts] = line.trim().split(/\s+/u);
    const argument = argumentParts.join(" ").trim();

    switch (command) {
      case "/help":
        printHelp(theme);
        return true;
      case "/status":
        printProviderStatus(
          theme,
          active,
          session,
          config.webSearch,
          config.webFetch,
        );
        return true;
      case "/web-search":
        process.stdout.write(
          `web-search：${config.webSearch ? theme.success("on") : theme.muted("off")}\n\n`,
        );
        return true;
      case "/web-fetch":
        process.stdout.write(
          `web-fetch：${config.webFetch ? theme.success("on") : theme.muted("off")}\n\n`,
        );
        return true;
      case "/provider": {
        if (argument.length === 0) {
          process.stdout.write(
            `当前 Provider：${theme.info(active.label)}\n可选：deepseek、seed\n\n`,
          );
          return true;
        }

        const normalized = argument.toLowerCase();

        if (normalized !== "deepseek" && normalized !== "seed") {
          process.stdout.write(
            `${theme.danger("未知 Provider")}：${argument}\n\n`,
          );
          return true;
        }

        switchProvider(normalized, undefined);
        process.stdout.write(
          `${theme.success("✓")} 已切换为 ${active.label}/${active.model}\n\n`,
        );
        return true;
      }
      case "/model": {
        if (argument.length === 0) {
          process.stdout.write(`当前模型：${theme.accent(active.model)}\n\n`);
          return true;
        }

        switchProvider(active.id, argument);
        process.stdout.write(
          `${theme.success("✓")} 已切换模型：${active.model}\n\n`,
        );
        return true;
      }
      case "/system":
        if (argument.length === 0) {
          process.stdout.write(
            `${theme.muted("当前系统提示词")}\n${session.systemPrompt}\n\n`,
          );
          return true;
        }

        session.setSystemPrompt(
          buildAppSystemPrompt(
            argument,
            config.webSearch,
            config.webFetch,
          ),
        );
        process.stdout.write(`${theme.success("✓")} 系统提示词已更新\n\n`);
        return true;
      case "/clear":
        session.clear();
        clearScreen(
          theme,
          active,
          session,
          config.webSearch,
          config.webFetch,
        );
        return true;
      case "/quit":
      case "/exit":
        exitRequested = true;
        readline.close();
        return false;
      default:
        process.stdout.write(
          `${theme.danger("未知命令")}：${command}，使用 /help 查看帮助。\n\n`,
        );
        return true;
    }
  };

  const handleMessage = async (input: string): Promise<void> => {
    const controller = new AbortController();
    activeAbort = controller;
    let started = false;
    let toolErrorReported = false;

    try {
      if (session instanceof AgentChatSession) {
        process.stdout.write(
          `\n${theme.bold(theme.reasoning("dsh"))} ${theme.muted(active.model)}\n`,
        );
        const output = await session.send(input, {
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === "tool-error") {
              toolErrorReported = true;
            }
            const line = formatAgentToolEvent(event, theme);

            if (line !== null) {
              process.stdout.write(line);
            }
          },
        });
        process.stdout.write(
          output.endsWith("\n") ? output : `${output}\n`,
        );
        process.stdout.write("\n");
        return;
      }

      for await (const event of session.send(input, controller.signal)) {
        if (event.type === "start") {
          started = true;
          process.stdout.write(
            `\n${theme.bold(theme.reasoning("dsh"))} ${theme.muted(event.model)}\n`,
          );
        } else if (event.type === "text-delta") {
          process.stdout.write(event.delta);
        }
      }

      if (started) {
        process.stdout.write("\n\n");
      }
    } catch (error) {
      if (controller.signal.aborted) {
        process.stdout.write(
          `\n${theme.warning("!")} 已中断当前回答。\n\n`,
        );
      } else if (!toolErrorReported) {
        process.stdout.write(
          `\n${theme.danger("×")} ${formatError(error)}\n\n`,
        );
      }
    } finally {
      activeAbort = null;
    }
  };

  readline.setPrompt(`${theme.accent("You")} ${theme.muted("›")} `);
  readline.prompt();

  for await (const line of readline) {
    if (exitRequested) {
      break;
    }

    const input = line.trim();

    if (input.length === 0) {
      readline.prompt();
      continue;
    }

    if (input.startsWith("/")) {
      try {
        const shouldContinue = await handleCommand(input);

        if (!shouldContinue) {
          break;
        }
      } catch (error) {
        process.stdout.write(
          `${theme.danger("×")} ${formatError(error)}\n\n`,
        );
      }
    } else {
      try {
        await handleMessage(input);
      } catch (error) {
        process.stdout.write(
          `${theme.danger("×")} ${formatError(error)}\n\n`,
        );
      }
    }

    if (!exitRequested) {
      readline.prompt();
    }
  }

  process.stdout.write(theme.muted("会话已结束。\n"));
}
