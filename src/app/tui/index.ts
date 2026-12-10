import { createInterface } from "node:readline";

import {
  AgentChatSession,
  ChatSession,
} from "../chat/index.js";
import { AgentLoopBudgetError } from "../../core/agent-loop/index.js";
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
  truncateVisible,
  viewWidth,
  visibleWidth,
} from "./layout.js";
import { extractHttpLinks } from "./links.js";
import { renderLogo } from "./logo.js";
import { renderMarkdown } from "./markdown.js";
import { createTheme, type AppTheme } from "./theme.js";
import {
  inspectWebRuntime,
  type SearchEngineStatus,
  type WebRuntimeStatus,
} from "./web-status.js";

const COMPACT_LABEL_WIDTH = 9;
const WIDE_LABEL_WIDTH = 12;

function field(
  theme: AppTheme,
  label: string,
  value: string,
  compact = false,
): string {
  const width = compact ? COMPACT_LABEL_WIDTH : WIDE_LABEL_WIDTH;
  return `${theme.muted(`${label}${" ".repeat(Math.max(1, width - label.length))}`)}${value}`;
}

function routingLabel(mode: string): string {
  return mode === "AUTO" ? "AUTO · ADAPTIVE" : `${mode} · PINNED`;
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

function compactToolName(name: string): string {
  switch (name) {
    case "web-search":
      return "search";
    case "web-fetch":
      return "fetch";
    case "web-assets":
      return "assets";
    case "web-image-search":
      return "images";
    default:
      return name;
  }
}

function buildHeaderRows(
  theme: AppTheme,
  active: ActiveProvider,
  web: WebRuntimeStatus,
  compact: boolean,
): readonly string[] {
  const searchState = web.searchEnabled
    ? `${theme.warning(web.searchMode)}  ${theme.muted(`· ${web.configuredEngineCount}/3 engines`)}`
    : theme.muted("off");
  const engineNames = web.engines
    .filter((engine) => engine.configured)
    .map((engine) => engine.label);
  const engineValue = !web.searchEnabled
    ? "off"
    : engineNames.length > 0
      ? engineNames.join(" · ")
      : "none";
  const toolNames = web.tools.map(compactToolName);
  const toolValue = compact
    ? `${toolNames.length} tools`
    : toolNames.length > 0
      ? toolNames.join(" · ")
      : "none";
  const hintValue = compact
    ? "/help for commands"
    : "Ask anything · /help for commands";
  const row = (label: string, value: string): string =>
    `${theme.muted(label.padEnd(6))}${value}`;

  return [
    theme.bold(theme.accent("Terminal Research Agent")),
    row(
      "模型",
      `${theme.info(active.label)}  ${theme.muted("·")}  ${theme.accent(active.model)}`,
    ),
    row("搜索", searchState),
    row("引擎", theme.muted(engineValue)),
    row("工具", theme.muted(toolValue)),
    row("提示", theme.muted(hintValue)),
  ];
}

function composeHero(
  theme: AppTheme,
  logo: readonly string[],
  rows: readonly string[],
  contentWidth: number,
): readonly string[] {
  const offset = Math.max(
    0,
    Math.floor((logo.length - rows.length) / 2),
  );
  const heroRows = logo.map((line, index) => {
    const text = rows[index - offset];
    return text === undefined
      ? line
      : `${line}  ${theme.muted("│")}  ${text}`;
  });
  const heroWidth = Math.max(
    0,
    ...heroRows.map((line) => visibleWidth(line)),
  );
  const padding = " ".repeat(
    Math.max(0, Math.floor((contentWidth - heroWidth) / 2)),
  );
  return heroRows.map((line) => `${padding}${line}`);
}

function printHeader(
  theme: AppTheme,
  active: ActiveProvider,
  web: WebRuntimeStatus,
): void {
  const width = viewWidth();
  const logo =
    terminalWidth() >= 32 ? renderLogo(theme.enabled) : [];
  const rows = buildHeaderRows(theme, active, web, width < 60);
  const titleRight = theme.success("● READY");

  process.stdout.write("\n");

  if (logo.length > 0 && width >= 80) {
    const hero = composeHero(theme, logo, rows, width - 4);
    process.stdout.write(
      `${panel(theme, "DSH  //  研究助手", hero, {
        width,
        titleRight,
        borderColor: theme.info,
      })}\n\n`,
    );
    return;
  }

  if (logo.length > 0) {
    process.stdout.write(
      `${logo.map((line) => `  ${line}`).join("\n")}\n\n`,
    );
  }

  process.stdout.write(
    `${panel(theme, "DSH  //  研究助手", rows, {
      width,
      titleRight,
      borderColor: theme.info,
    })}\n\n`,
  );
}

function inputBoxTop(theme: AppTheme, model: string): string {
  const width = viewWidth();
  const hint = width >= 64 ? theme.muted("Ctrl+C 中断") : "";
  const hintSegment = hint === "" ? "" : ` ${hint} `;
  const title = truncateVisible(
    `输入  //  ${model.toUpperCase()}`,
    Math.max(0, width - 8 - visibleWidth(hintSegment)),
  );
  const fill = Math.max(
    0,
    width - visibleWidth(title) - visibleWidth(hintSegment) - 5,
  );
  return `${theme.info("╭─ ")}${theme.bold(theme.accent(title))}${theme.info(` ${"─".repeat(fill)}`)}${hintSegment}${theme.info("╮")}\n`;
}

function inputBoxBottom(theme: AppTheme): string {
  return `${theme.info(`╰${"─".repeat(viewWidth() - 2)}╯`)}\n`;
}

function inputPrompt(theme: AppTheme): string {
  return `${theme.info("│")} ${theme.accent("❯")} `;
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
    ], {
      width: viewWidth(),
    })}\n\n`,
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
    ], {
      width: viewWidth(),
    })}\n\n`,
  );
}

function printProviderStatus(
  theme: AppTheme,
  active: ActiveProvider,
  session: { readonly messages: readonly unknown[] },
  web: WebRuntimeStatus,
  limits: {
    readonly maxSteps: number;
    readonly maxToolCalls: number;
    readonly maxTokens: number;
    readonly finalizationReserveTokens: number;
    readonly maxSources: number;
    readonly maxCandidateUrls: number;
  },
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
      "",
      theme.muted("RUN LIMITS"),
      field(theme, "TIME", theme.success("unlimited")),
      field(theme, "STEPS", String(limits.maxSteps)),
      field(theme, "TOOL CALLS", String(limits.maxToolCalls)),
      field(theme, "TOKENS", String(limits.maxTokens)),
      field(
        theme,
        "RESERVE",
        String(limits.finalizationReserveTokens),
      ),
      field(theme, "SOURCES", `${limits.maxSources} soft`),
      field(
        theme,
        "CANDIDATES",
        `${limits.maxCandidateUrls} hard`,
      ),
    ], {
      width: viewWidth(),
    })}\n\n`,
  );
}

function clearScreen(
  theme: AppTheme,
  active: ActiveProvider,
  web: WebRuntimeStatus,
): void {
  process.stdout.write("\u001b[2J\u001b[H");
  printHeader(theme, active, web);
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function printMarkdownResponse(
  theme: AppTheme,
  model: string,
  markdown: string,
): void {
  const width = viewWidth();
  const contentWidth = Math.max(16, width - 4);
  const rendered = renderMarkdown(markdown, theme, contentWidth);
  process.stdout.write(
    `${panel(
      theme,
      `RESPONSE  //  ${model.toUpperCase()}`,
      rendered.split("\n"),
      {
        borderColor: theme.info,
        titleColor: theme.info,
        width,
      },
    )}\n`,
  );

  const links = extractHttpLinks(markdown);
  if (links.length > 0) {
    process.stdout.write(
      `\n${theme.bold(theme.info("LINKS  /  OPEN"))}\n${theme.info("─".repeat(width))}\n${links.join("\n")}\n`,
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
        maxToolCalls: config.maxToolCalls,
        maxTokens: config.maxTokens,
        finalizationReserveTokens: config.finalizationReserveTokens,
        maxSources: config.maxSources,
        maxCandidateUrls: config.maxCandidateUrls,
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

  printHeader(theme, active, webRuntime);

  const readline = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  const showPrompt = (): void => {
    process.stdout.write(inputBoxTop(theme, active.model));
    readline.setPrompt(inputPrompt(theme));
    readline.prompt();
  };

  readline.on("SIGINT", () => {
    if (activeAbort !== null) {
      activeAbort.abort();
      return;
    }

    exitRequested = true;
    process.stdout.write("\n");
    process.stdout.write(inputBoxBottom(theme));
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
          {
            maxSteps: config.maxSteps,
            maxToolCalls: config.maxToolCalls,
            maxTokens: config.maxTokens,
            finalizationReserveTokens:
              config.finalizationReserveTokens,
            maxSources: config.maxSources,
            maxCandidateUrls: config.maxCandidateUrls,
          },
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
        clearScreen(theme, active, webRuntime);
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

    try {
      if (session instanceof AgentChatSession) {
        process.stdout.write(
          `\n${theme.reasoning("◆")} ${theme.bold(theme.accent("dsh"))} ${theme.muted(`/ ${active.model}`)}\n`,
        );
        const output = await session.send(input, {
          signal: controller.signal,
          onEvent: (event) => {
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
      } else if (!(error instanceof AgentLoopBudgetError)) {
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
    process.stdout.write(inputBoxBottom(theme));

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

  if (!exitRequested) {
    process.stdout.write("\n");
    process.stdout.write(inputBoxBottom(theme));
  }

  process.stdout.write(theme.muted("会话已结束。\n"));
}
