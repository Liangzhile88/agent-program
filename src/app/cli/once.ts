import { AgentChatSession } from "../chat/index.js";
import { ChatSession } from "../chat/index.js";
import type { AppConfig } from "../config.js";
import { buildAppSystemPrompt } from "../prompt.js";
import { createActiveProvider } from "../providers.js";
import { createTheme } from "../tui/theme.js";
import { createConfiguredTools } from "../tools.js";
import { formatAgentToolEvent } from "../tool-events.js";

export async function runOnce(config: AppConfig): Promise<void> {
  const prompt = config.prompt;

  if (prompt === undefined) {
    throw new Error("单次执行缺少问题文本。");
  }

  const active = createActiveProvider({
    provider: config.provider,
    ...(config.model === undefined ? {} : { model: config.model }),
  });
  const systemPrompt = buildAppSystemPrompt(
    config.systemPrompt,
    config.webSearch,
    config.webFetch,
    config.webSearch || config.webFetch,
  );
  const tools = createConfiguredTools(config);
  const theme = createTheme(config.color);

  if (config.webSearch || config.webFetch) {
    const session = new AgentChatSession({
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
    });
    const output = await session.send(prompt, {
      onEvent: (event) => {
        const line = formatAgentToolEvent(event, theme);

        if (line !== null) {
          process.stderr.write(line);
        }
      },
    });
    process.stdout.write(output.endsWith("\n") ? output : `${output}\n`);
    return;
  }

  const session = new ChatSession({
    provider: active.provider,
    providerLabel: active.label,
    model: active.model,
    systemPrompt,
    temperature: config.temperature,
    ...(config.maxOutputTokens === undefined
      ? {}
      : { maxOutputTokens: config.maxOutputTokens }),
  });
  let answer = "";

  for await (const event of session.send(prompt)) {
    if (event.type === "text-delta") {
      answer += event.delta;
    }
  }

  process.stdout.write(answer.endsWith("\n") ? answer : `${answer}\n`);
}
