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
import {
  panel,
  terminalWidth,
} from "./layout.js";
import { extractHttpLinks } from "./links.js";
import { renderMarkdown } from "./markdown.js";
import { createTheme, type AppTheme } from "./theme.js";
import {
  inspectWebRuntime,
  type SearchEngineStatus,
  type WebRuntimeStatus,
} from "./web-status.js";

function displayPath(path: string): string {
  const home = homedir();
  return path.startsWith(home) ? `~${path.slice(home.length)}` : path;
}

function field(
  theme: AppTheme,
  label: string,
  value: string,
  compact = false,
): string {
  return `${theme.muted(`${label}${" ".repeat(compact ? Math.max(1, 7 - label.length) : Math.max(1, 12 - label.length))}`)}${value}`;
}

function routingLabel(mode: string): string {
  return mode === "AUTO" ? "AUTO · ADAPTIVE" : `${mode} · PINNED`;
}

function engineBadge(
  theme: AppTheme,
  engine: SearchEngineStatus,
): string {
  return engine.configured
    ? `${theme.success("●")} ${theme.info(engine.label)}`
    : `${theme.muted("○")} ${theme.muted(engine.label)}`;
}

function engineStatusLine(
  theme: AppTheme,
  engine: SearchEngineStatus,
  compact: boolean,
): string {
  const label = engine.label
    .toUpperCase()
    .padEnd(compact ? 10 : 12);
  const state = engine.configured
    ? theme.success("● configured")
    : theme.muted("○ no key");

  if (compact) {
    return `${theme.muted(label)}${engine.configured ? theme.success("●") : theme.muted("○")} ${theme.muted(engine.capabilities.join("/"))}`;
  }

  return `${theme.muted(label)}${state}   ${theme.muted(engine.capabilities.join(" · "))}`;
}

function printHeader(
  theme: AppTheme,
  active: ActiveProvider,
  messageCount: number,
  web: WebRuntimeStatus,
): void {
  const compact = terminalWidth() < 72;
  const toolsRow =
    web.tools.length === 0
      ? field(theme, "TOOLS", theme.muted("none"), compact)
      : compact
        ? field(
            theme,
            "TOOLS",
            `${theme.success(`${web.tools.length} online`)}  ${theme.muted("·  /status")}`,
            true,
          )
        : field(
            theme,
            "TOOLS",
            theme.success(web.tools.join("  ·  ")),
          );
  const statusRows = compact
    ? [
        field(
          theme,
          "STATUS",
          `${theme.success("● READY")}  ${theme.muted("·")}  ${theme.info(active.label)}`,
          true,
        ),
        field(
          theme,
          "CORE",
          `${theme.accent(active.model)}  ${theme.muted("·")}  ${messageCount} msg`,
          true,
        ),
        field(theme, "DIR", theme.muted(displayPath(process.cwd())), true),
      ]
    : [
        field(
          theme,
          "STATUS",
          `${theme.success("● READY")}  ${theme.muted("·")}  ${theme.info(active.label)}  ${theme.muted("·")}  ${theme.accent(active.model)}`,
        ),
        field(theme, "SESSION", theme.muted(`${messageCount} messages`)),
        field(
          theme,
          "WORKSPACE",
          theme.muted(displayPath(process.cwd())),
        ),
      ];
  const engineBadges = web.engines.map((engine) =>
    engineBadge(theme, engine),
  );
  const engineSummary = engineBadges.join("   ");
  const compactEngineRows = [
    field(
      theme,
      "ENGINES",
      engineBadges.slice(0, 2).join("  "),
      true,
    ),
    ...engineBadges
      .slice(2)
      .map((badge) => `${" ".repeat(8)}${badge}`),
  ];
  const searchState = web.searchEnabled
    ? theme.warning(routingLabel(web.searchMode))
    : theme.muted("OFF");
  const searchRows = compact
    ? [
        field(
          theme,
          "SEARCH",
          `${searchState}  ${theme.muted(`${web.configuredEngineCount}/3`)}`,
          true,
        ),
        ...compactEngineRows,
      ]
    : [
        field(
          theme,
          "SEARCH",
          `${searchState}   ${engineSummary}`,
        ),
      ];

  process.stdout.write(
    `${panel(theme, "DSH  //  RESEARCH AGENT", [
      ...statusRows,
      ...searchRows,
      toolsRow,
    ])}\n\n`,
  );
}

function printHelp(theme: AppTheme): void {
  process.stdout.write(
    `${panel(theme, "COMMANDS", [
      theme.muted("SESSION"),
      `${theme.accent("/help")}       显示帮助`,
      `${theme.accent("/status")}     查看会话状态`,
      `${theme.accent("/clear")}      清屏并清空当前会话`,
      `${theme.accent("/quit")}       退出`,
      "",
      theme.muted("MODEL & TOOLS"),
      `${theme.accent("/provider")}   切换 DeepSeek / Seed`,
      `${theme.accent("/model")}      查看或切换当前模型`,
      `${theme.accent("/system")}     查看或设置系统提示词`,
      `${theme.accent("/web-search")} 查看搜索引擎与路由状态`,
      `${theme.accent("/web-fetch")}  查看网页抓取状态`,
      "",
      theme.muted("Ctrl+C  中断当前回答；空闲时退出。"),
    ])}\n\n`,
  );
}

function printSearchStatus(
  theme: AppTheme,
  web: WebRuntimeStatus,
): void {
  const compact = terminalWidth() < 72;
  process.stdout.write(
    `${panel(theme, "SEARCH FABRIC", [
      `${theme.muted("ROUTER")}      ${web.searchEnabled ? theme.warning(routingLabel(web.searchMode)) : theme.muted("DISABLED")}`,
      `${theme.muted("AVAILABLE")}   ${theme.success(`${web.configuredEngineCount}/3`)} ${theme.muted("configured")}`,
      "",
      ...web.engines.map((engine) =>
        engineStatusLine(theme, engine, compact),
      ),
      "",
      `${theme.muted("POLICY")}      ${theme.muted("quality · latency · fallback · exploration")}`,
    ])}\n\n`,
  );
}

function printProviderStatus(
  theme: AppTheme,
  active: ActiveProvider,
  session: { readonly messages: readonly unknown[] },
  web: WebRuntimeStatus,
): void {
  const compact = terminalWidth() < 72;
  process.stdout.write(
    `${panel(theme, "RUNTIME CONTROL", [
      theme.muted("CORE"),
      field(theme, "PROVIDER", theme.info(active.label)),
      field(theme, "MODEL", theme.accent(active.model)),
      field(theme, "MESSAGES", String(session.messages.length)),
      "",
      theme.muted("RETRIEVAL"),
      field(
        theme,
        "SEARCH",
        web.searchEnabled
          ? `${theme.success("● enabled")}  ${theme.warning(routingLabel(web.searchMode))}`
          : theme.muted("○ disabled"),
      ),
      field(
        theme,
        "FETCH",
        web.fetchEnabled
          ? `${theme.success("● enabled")}  ${theme.warning(routingLabel(web.fetchMode))}`
          : theme.muted("○ disabled"),
      ),
      "",
      ...web.engines.map((engine) =>
        engineStatusLine(theme, engine, compact),
      ),
      "",
      theme.muted("WORKFLOW"),
      field(
        theme,
        "TOOLS",
        web.tools.length > 0
          ? theme.success(web.tools.join(" · "))
          : theme.muted("none"),
      ),
    ])}\n\n`,
  );
}

function clearScreen(
  theme: AppTheme,
  active: ActiveProvider,
  session: { readonly messages: readonly unknown[] },
  web: WebRuntimeStatus,
): void {
  process.stdout.write("\u001b[2J\u001b[H");
  printHeader(
    theme,
    active,
    session.messages.length,
    web,
  );
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function printMarkdownResponse(
  theme: AppTheme,
  model: string,
  markdown: string,
): void {
  const contentWidth = Math.max(16, terminalWidth() - 4);
  const rendered = renderMarkdown(markdown, theme, contentWidth);
  process.stdout.write(
    `${panel(
      theme,
      `RESPONSE  //  ${model.toUpperCase()}`,
      rendered.split("\n"),
      {
        borderColor: theme.info,
        titleColor: theme.info,
      },
    )}\n`,
  );

  const links = extractHttpLinks(markdown);
  if (links.length > 0) {
    process.stdout.write(
      `\n${theme.bold(theme.info("LINKS  /  OPEN"))}\n${theme.info("─".repeat(terminalWidth()))}\n${links.join("\n")}\n`,
    );
  }
}

export async function runInteractiveChat(config: AppConfig): Promise<void> {
  const theme = createTheme(config.color);
  const webRuntime = inspectWebRuntime(config);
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
    config.webSearch || config.webFetch,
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
    webRuntime,
  );
  process.stdout.write(
    `${panel(theme, "QUICK START", [
      `${theme.success("›")} 输入任务，按 Enter 发送`,
      `${theme.muted("commands")}  ${theme.accent("/help")}  ${theme.accent("/status")}  ${theme.accent("/quit")}`,
    ])}\n\n`,
  );

  const readline = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  const showPrompt = (): void => {
    readline.setPrompt(
      `${theme.muted(`[${active.model}]`)} ${theme.accent("You")} ${theme.muted("›")} `,
    );
    readline.prompt();
  };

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
          webRuntime,
        );
        return true;
      case "/web-search":
        printSearchStatus(theme, webRuntime);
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
            config.webSearch || config.webFetch,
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
          webRuntime,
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
          `\n${theme.reasoning("◆")} ${theme.bold(theme.accent("dsh"))} ${theme.muted(`/ ${active.model}`)}\n`,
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
        process.stdout.write("\n");
        printMarkdownResponse(theme, active.model, output);
        process.stdout.write(
          `${theme.success("✓")} ${theme.muted(`complete · ${session.messages.length} messages`)}\n\n`,
        );
        return;
      }

      for await (const event of session.send(input, controller.signal)) {
        if (event.type === "start") {
          started = true;
          process.stdout.write(
            `\n${theme.reasoning("◆")} ${theme.bold(theme.accent("dsh"))} ${theme.muted(`/ ${event.model}`)}\n`,
          );
        } else if (event.type === "text-delta") {
          process.stdout.write(event.delta);
        }
      }

      if (started) {
        process.stdout.write(
          `${theme.success("✓")} ${theme.muted(`complete · ${session.messages.length} messages`)}\n\n`,
        );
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

  showPrompt();

  for await (const line of readline) {
    if (exitRequested) {
      break;
    }

    const input = line.trim();

    if (input.length === 0) {
      showPrompt();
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
      showPrompt();
    }
  }

  process.stdout.write(theme.muted("会话已结束。\n"));
}
