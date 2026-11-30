import { resolve } from "node:path";

const DEFAULT_DATA_DIR = "data";
const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) " +
  "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 " +
  "Mobile/15E148 Safari/604.1";

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export interface ProjectConfig {
  readonly dataDir: string;
  readonly userAgent: string;
  readonly requestTimeoutMs: number;
  readonly snapshotConcurrency: number;
}

export function loadConfig(): ProjectConfig {
  return {
    dataDir: resolve(process.env.DATA_DIR?.trim() || DEFAULT_DATA_DIR),
    userAgent:
      process.env.HTTP_USER_AGENT?.trim() || DEFAULT_USER_AGENT,
    requestTimeoutMs: positiveInteger(
      process.env.HTTP_TIMEOUT_MS,
      15_000,
    ),
    snapshotConcurrency: positiveInteger(
      process.env.SNAPSHOT_CONCURRENCY,
      4,
    ),
  };
}
