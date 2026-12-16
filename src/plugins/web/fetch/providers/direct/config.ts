const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_BYTES = 2_000_000;
const DEFAULT_MAX_REDIRECTS = 5;

export interface DirectFetchConfig {
  readonly timeoutMs: number;
  readonly maxBytes: number;
  readonly maxRedirects: number;
}

export interface DirectFetchConfigOptions {
  readonly timeoutMs?: number;
  readonly maxBytes?: number;
  readonly maxRedirects?: number;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

export function loadDirectFetchConfig(
  options: DirectFetchConfigOptions = {},
): DirectFetchConfig {
  return {
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(
        Number(process.env.DIRECT_FETCH_TIMEOUT_MS),
        DEFAULT_TIMEOUT_MS,
      ),
    ),
    maxBytes: positiveInteger(
      options.maxBytes,
      positiveInteger(
        Number(process.env.DIRECT_FETCH_MAX_BYTES),
        DEFAULT_MAX_BYTES,
      ),
    ),
    maxRedirects: positiveInteger(
      options.maxRedirects,
      DEFAULT_MAX_REDIRECTS,
    ),
  };
}
