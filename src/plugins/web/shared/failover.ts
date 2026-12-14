import { WebProviderError } from "./errors.js";

const DEFAULT_COOLDOWN_MS = 30_000;
const MAX_COOLDOWN_MS = 5 * 60_000;

export interface FailoverStateOptions {
  readonly now?: () => number;
  readonly cooldownMs?: number;
  readonly maxCooldownMs?: number;
}

export class ProviderFailoverState {
  private readonly now: () => number;
  private readonly cooldownMs: number;
  private readonly maxCooldownMs: number;
  private readonly unavailable = new Set<string>();
  private readonly cooldownUntil = new Map<string, number>();
  private readonly consecutiveFailures = new Map<string, number>();

  constructor(options: FailoverStateOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    this.maxCooldownMs = options.maxCooldownMs ?? MAX_COOLDOWN_MS;
  }

  isUnavailable(providerId: string): boolean {
    return this.unavailable.has(providerId);
  }

  isCoolingDown(providerId: string): boolean {
    const until = this.cooldownUntil.get(providerId) ?? 0;
    return this.now() < until;
  }

  isReady(providerId: string): boolean {
    return !this.isUnavailable(providerId) && !this.isCoolingDown(providerId);
  }

  recordSuccess(providerId: string): void {
    this.consecutiveFailures.delete(providerId);
    this.cooldownUntil.delete(providerId);
  }

  recordFailure(providerId: string, error: WebProviderError): void {
    const status = error.status;

    if (status === 401) {
      this.unavailable.add(providerId);
      return;
    }

    if (error.code === "empty_content") {
      return;
    }

    // 单条 URL/请求级失败不代表整个 Provider 不健康，不应冷却后续无关请求。
    if (status === null && !error.retryable) {
      return;
    }

    if (
      status !== null &&
      status >= 400 &&
      status < 500 &&
      status !== 403 &&
      status !== 408 &&
      status !== 429
    ) {
      return;
    }

    const failures = (this.consecutiveFailures.get(providerId) ?? 0) + 1;
    this.consecutiveFailures.set(providerId, failures);
    const delay =
      status === 429
        ? Math.min(this.cooldownMs * 2 ** (failures - 1), this.maxCooldownMs)
        : this.cooldownMs;

    this.cooldownUntil.set(providerId, this.now() + delay);
  }
}