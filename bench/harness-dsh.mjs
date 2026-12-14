#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function redactSecret(value, secret) {
  return secret.length === 0
    ? value
    : value.split(secret).join("[redacted]");
}

function stripAttachmentUrls(value) {
  let images = 0;
  let files = 0;

  return value
    .replace(/!\[[^\]]*\]\((?:https?:\/\/[^)\s]+)\)/gu, () => {
      images += 1;
      return `![附件 ${images}]`;
    })
    .replace(
      /\[(?:附件|attachment)[^\]]*\]\((?:https?:\/\/[^)\s]+)\)/giu,
      () => {
        files += 1;
        return `[附件 ${files}]`;
      },
    );
}

function endpointHost(value) {
  try {
    return new URL(value).host;
  } catch {
    return "(invalid)";
  }
}

function parseArgs(argv) {
  let baseurl;
  let key;
  let prompt;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === "--baseurl") {
      baseurl = argv[index + 1];
      index += 1;
    } else if (argument === "--key") {
      key = argv[index + 1];
      index += 1;
    } else if (argument === "prompt") {
      prompt = argv[index + 1];
      index += 1;
    } else {
      fail(`未知参数：${argument ?? "(空)"}`);
    }
  }

  if (!baseurl || !key || prompt === undefined) {
    fail(
      "用法：harness-dsh --baseurl <模型地址> --key <临时凭据> prompt <提示词>",
    );
  }

  return { baseurl, key, prompt };
}

function usesDeepSeekWebTools(document) {
  return ["webSearch", "webFetch"].some((section) => {
    const tools = document?.[section];

    if (tools === undefined || tools.enabled === false) {
      return false;
    }

    const provider =
      typeof tools.provider === "string"
        ? tools.provider.trim().toLowerCase()
        : "deepseek";
    const fallbacks = Array.isArray(tools.fallbackProviders)
      ? tools.fallbackProviders.map((value) =>
          String(value).trim().toLowerCase(),
        )
      : [];

    return (
      provider === "deepseek" ||
      provider === "auto" ||
      fallbacks.includes("deepseek")
    );
  });
}

const { baseurl, key, prompt } = parseArgs(process.argv.slice(2));
const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = dirname(scriptDir);
const entry = join(projectRoot, "dist", "app", "main.js");
const config = join(scriptDir, "harness.config.json");
const envFile = join(projectRoot, ".env");

if (!existsSync(entry)) {
  fail(`找不到构建产物：${entry}，请先在项目根目录运行 npm run build`);
}

if (!existsSync(config)) {
  fail(`找不到 bench 配置：${config}`);
}

let benchConfig;

try {
  benchConfig = JSON.parse(readFileSync(config, "utf8"));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  fail(`无法解析 bench 配置：${message}`);
}

if (usesDeepSeekWebTools(benchConfig)) {
  fail(
    "bench 配置启用了 DeepSeek 搜索/抓取（provider、auto 或 fallback）：平台跑分会用你的 DEEPSEEK_API_KEY 计费。请改用 Serper/Tavily，或移除 DeepSeek fallback。",
  );
}

const startedAt = Date.now();
const logDir = join(scriptDir, "runs");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const promptHash = createHash("sha256")
  .update(prompt)
  .digest("hex")
  .slice(0, 12);
const eventLog = join(logDir, `${stamp}-${promptHash}-events.jsonl`);
const args = [];

try {
  mkdirSync(logDir, { recursive: true });
  writeFileSync(
    eventLog,
    `${JSON.stringify({
      time: new Date(startedAt).toISOString(),
      type: "harness-start",
      node: process.version,
      baseurlHost: endpointHost(baseurl),
      httpProxy: Boolean(
        process.env.HTTP_PROXY || process.env.http_proxy,
      ),
      httpsProxy: Boolean(
        process.env.HTTPS_PROXY || process.env.https_proxy,
      ),
      noProxy: Boolean(
        process.env.NO_PROXY || process.env.no_proxy,
      ),
      nodeExtraCa: Boolean(process.env.NODE_EXTRA_CA_CERTS),
      nodeUseEnvProxy: process.env.NODE_USE_ENV_PROXY ?? null,
      prompt: redactSecret(prompt, key),
      promptLength: prompt.length,
      keyLength: key.length,
    })}\n`,
    "utf8",
  );
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`事件日志初始化失败：${message}\n`);
}

if (existsSync(envFile)) {
  args.push(`--env-file=${envFile}`);
  process.loadEnvFile(envFile);
}

args.push(entry, "--config", config, "prompt", prompt);

// The harness key overrides DEEPSEEK_API_KEY for the LLM; keep tool keys from .env separate.
const toolDeepSeekKey = process.env.DEEPSEEK_API_KEY?.trim() || key;

const result = spawnSync(process.execPath, args, {
  cwd: process.cwd(),
  env: {
    ...process.env,
    DEEPSEEK_BASE_URL: baseurl,
    DEEPSEEK_API_KEY: key,
    DEEPSEEK_TIMEOUT_MS:
      process.env.DEEPSEEK_TIMEOUT_MS || "45000",
    DSH_EVENT_LOG: eventLog,
    DEEPSEEK_SEARCH_API_KEY:
      process.env.DEEPSEEK_SEARCH_API_KEY || toolDeepSeekKey,
    DEEPSEEK_FETCH_API_KEY:
      process.env.DEEPSEEK_FETCH_API_KEY ||
      process.env.DEEPSEEK_SEARCH_API_KEY ||
      toolDeepSeekKey,
  },
  encoding: "utf8",
  maxBuffer: 24 * 1024 * 1024,
  stdio: ["ignore", "pipe", "pipe"],
});

const stderr = redactSecret(result.stderr ?? "", key);
const answer = redactSecret((result.stdout ?? "").trimEnd(), key);
const safePrompt = redactSecret(prompt, key);

try {
  appendFileSync(
    eventLog,
    `${JSON.stringify({
      time: new Date().toISOString(),
      type: "harness-end",
      status: result.status,
      signal: result.signal,
      error: result.error?.message ?? null,
      durationMs: Date.now() - startedAt,
    })}\n`,
    "utf8",
  );
} catch {
  // The agent result log below is the primary record.
}

if (stderr) {
  process.stderr.write(stderr);
}

try {
  writeFileSync(
    join(logDir, `${stamp}-${promptHash}.json`),
    `${JSON.stringify(
      {
        time: new Date().toISOString(),
        durationMs: Date.now() - startedAt,
        status: result.status,
        prompt: safePrompt,
        answer,
        stderr,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`本地记录写入失败：${message}\n`);
}

if (result.error) {
  fail(`启动 Agent 失败：${result.error.message}`);
}

if (result.status !== 0) {
  fail(`Agent 退出状态码：${result.status ?? "unknown"}`);
}

if (answer.trim() === "") {
  fail("Agent 没有输出答案。");
}

const tracePath = join(process.cwd(), "harness-trace.jsonl");
const traceLines = [
  {
    seq: 0,
    turn: 1,
    time: startedAt,
    role: "user",
    content: stripAttachmentUrls(safePrompt),
  },
  {
    seq: 1,
    turn: 1,
    time: Date.now(),
    role: "assistant",
    content: answer,
  },
];

writeFileSync(
  tracePath,
  `${traceLines.map((line) => JSON.stringify(line)).join("\n")}\n`,
  "utf8",
);

const payload = {
  answer,
  outputs: [],
  trace: tracePath,
};

process.stdout.write(
  `<hb_result>\n${JSON.stringify(payload)}\n</hb_result>\n`,
);
