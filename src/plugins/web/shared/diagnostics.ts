import { WebProviderError } from "./errors.js";

export type WebSearchAttemptOutcome =
  | "success"
  | "empty"
  | "low_quality"
  | "error";

export interface WebSearchAttemptDiagnostic {
  readonly type: "web-search-attempt";
  readonly providerId: string;
  readonly attempt: number;
  readonly fallback: boolean;
  readonly outcome: WebSearchAttemptOutcome;
  readonly selected: boolean;
  readonly durationMs: number;
  readonly resultCount?: number;
  readonly qualityScore?: number;
  readonly degraded: boolean;
  readonly droppedFilters: readonly string[];
  readonly limitClamped: boolean;
  readonly status?: number | null;
  readonly code?: string | null;
  readonly retryable?: boolean;
  readonly error?: string;
}

export interface WebFetchAttemptDiagnostic {
  readonly type: "web-fetch-attempt";
  readonly providerId: string;
  readonly attempt: number;
  readonly fallback: boolean;
  readonly outcome: "success" | "low_quality" | "error";
  readonly selected: boolean;
  readonly durationMs: number;
  readonly contentChars?: number;
  readonly qualityCode?: string | null;
  readonly status?: number | null;
  readonly code?: string | null;
  readonly retryable?: boolean;
  readonly error?: string;
}

export interface WebFetchSelectedDiagnostic {
  readonly type: "web-fetch-selected";
  readonly providerId: string;
  readonly lowQuality: boolean;
  readonly contentChars: number;
  readonly qualityCode?: string | null;
}

export interface WebFetchCacheDiagnostic {
  readonly type: "web-fetch-cache";
  readonly providerId: string;
  readonly hit: boolean;
}

export type WebDiagnosticEvent =
  | WebSearchAttemptDiagnostic
  | WebFetchAttemptDiagnostic
  | WebFetchSelectedDiagnostic
  | WebFetchCacheDiagnostic;

export type WebDiagnosticHandler = (event: WebDiagnosticEvent) => void;

const SECRET_PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/\bbearer\s+[A-Za-z0-9._~+/=-]+/giu, "Bearer ***"],
  [/\b(?:sk|tvly|fc|serper|jina)[-_][A-Za-z0-9_-]{6,}\b/giu, "[redacted]"],
  [/([?&](?:api[_-]?key|key|token|access_token)=)[^&\s#]+/giu, "$1***"],
  [
    /\b(api[_-]?key|token|access_token)\s*[:=]\s*[^\s,;]+/giu,
    "$1=***",
  ],
  [
    /\bauthorization\s*[:=]\s*(?!Bearer \*\*\*|Basic \*\*\*)[^\s,;]+/giu,
    "authorization=***",
  ],
];

export function sanitizeDiagnosticText(
  value: string,
  maxLength = 240,
): string {
  const bounded = value.length > 2000 ? value.slice(0, 2000) : value;
  let redacted = bounded;

  for (const [pattern, replacement] of SECRET_PATTERNS) {
    redacted = redacted.replace(pattern, replacement);
  }

  return redacted.length > maxLength
    ? `${redacted.slice(0, maxLength)}…`
    : redacted;
}

export interface ProviderErrorDiagnostic {
  readonly error: string;
  readonly status?: number | null;
  readonly code?: string | null;
  readonly retryable?: boolean;
}

export function diagnosticError(error: unknown): ProviderErrorDiagnostic {
  const message = error instanceof Error ? error.message : String(error);

  return {
    error: sanitizeDiagnosticText(message),
    ...(error instanceof WebProviderError
      ? {
          status: error.status,
          code: error.code,
          retryable: error.retryable,
        }
      : {}),
  };
}

export function emitWebDiagnostic(
  handler: WebDiagnosticHandler | undefined,
  event: WebDiagnosticEvent,
): void {
  if (handler === undefined) {
    return;
  }

  try {
    handler(event);
  } catch {
    // Diagnostics must never break tool execution.
  }
}
