export class LlmError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LlmError";
  }
}

export class LlmConfigurationError extends LlmError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LlmConfigurationError";
  }
}

export class LlmProviderError extends LlmError {
  readonly status: number | null;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: {
      readonly status?: number;
      readonly retryable?: boolean;
      readonly cause?: unknown;
    } = {},
  ) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "LlmProviderError";
    this.status = options.status ?? null;
    this.retryable = options.retryable ?? false;
  }
}
