import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { runOnce } from "../../src/app/cli/once.js";
import { parseAppConfig } from "../../src/app/config.js";

describe("runOnce event log diagnostics", () => {
  let tempDir: string | undefined;

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (tempDir !== undefined) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = undefined;
    }
  });

  it("writes provider attempt events and safe tool summaries", async () => {
    tempDir = mkdtempSync(join(tmpdir(), "dsh-event-log-"));
    const eventLog = join(tempDir, "events.jsonl");
    vi.stubEnv("DSH_EVENT_LOG", eventLog);
    vi.stubEnv("DEEPSEEK_API_KEY", "llm-test-key");
    vi.stubEnv("SERPER_API_KEY", "serper-test-key");
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    let llmCalls = 0;
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request): Promise<Response> => {
        const url = String(input);

        if (url.endsWith("/chat/completions")) {
          llmCalls += 1;

          if (llmCalls === 1) {
            return Response.json({
              model: "deepseek-flash",
              choices: [
                {
                  finish_reason: "tool_calls",
                  message: {
                    role: "assistant",
                    content: "",
                    tool_calls: [
                      {
                        id: "call-search",
                        type: "function",
                        function: {
                          name: "web-search",
                          arguments: JSON.stringify({
                            query: "SECRET_QUERY_SENTINEL",
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            });
          }

          return Response.json({
            model: "deepseek-flash",
            choices: [
              {
                finish_reason: "stop",
                message: {
                  role: "assistant",
                  content: "最终答案",
                },
              },
            ],
          });
        }

        if (url.startsWith("https://google.serper.dev/")) {
          return Response.json({
            organic: [
              {
                title: "Example result",
                link: "https://example.com/result",
                snippet: "Result snippet",
                position: 1,
              },
            ],
          });
        }

        return Response.json({}, { status: 404 });
      },
    );
    const config = parseAppConfig(["prompt", "查询示例"], process.env, false, {
      provider: "deepseek",
      webSearch: true,
      webFetch: false,
      webSearchProvider: "serper",
      webSearchFallbackProviders: [],
    });

    await runOnce(config);

    const records = readFileSync(eventLog, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);

    const attempt = records.find(
      (record) => record.type === "web-search-attempt",
    );
    expect(attempt).toMatchObject({
      providerId: "serper",
      attempt: 1,
      fallback: false,
      outcome: "success",
      selected: true,
      resultCount: 1,
      degraded: false,
      droppedFilters: [],
    });

    const toolEnd = records.find((record) => record.type === "tool-end");
    expect(toolEnd).toMatchObject({
      tool: "web-search",
      providerId: "serper",
      resultCount: 1,
    });
    const serializedToolEnd = JSON.stringify(toolEnd);
    expect(serializedToolEnd).not.toContain("https://example.com/result");
    expect(serializedToolEnd).not.toContain("Result snippet");
    expect(serializedToolEnd).not.toContain("SECRET_QUERY_SENTINEL");
    expect(serializedToolEnd).not.toContain("llm-test-key");
  });
});
