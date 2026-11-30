export class WebToolError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "WebToolError";
  }
}

export class WebSearchConfigurationError extends WebToolError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "WebSearchConfigurationError";
  }
}

export class WebSearchInputError extends WebToolError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "WebSearchInputError";
  }
}

export class WebProviderError extends WebToolError {
  readonly providerId: string;
  readonly status: number | null;
  readonly code: string | null;
  readonly retryable: boolean;

  constructor(
    providerId: string,
    message: string,
    options: {
      readonly status?: number;
      readonly code?: string;
      readonly retryable?: boolean;
      readonly cause?: unknown;
    } = {},
  ) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "WebProviderError";
    this.providerId = providerId;
    this.status = options.status ?? null;
    this.code = options.code ?? null;
    this.retryable = options.retryable ?? false;
  }
}

export class WebSearchProviderError extends WebProviderError {
  constructor(
    providerId: string,
    message: string,
    options: {
      readonly status?: number;
      readonly code?: string;
      readonly retryable?: boolean;
      readonly cause?: unknown;
    } = {},
  ) {
    super(providerId, message, options);
    this.name = "WebSearchProviderError";
  }
}

export class WebFetchConfigurationError extends WebToolError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "WebFetchConfigurationError";
  }
}

export class WebFetchInputError extends WebToolError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "WebFetchInputError";
  }
}

export class WebFetchProviderError extends WebProviderError {
  constructor(
    providerId: string,
    message: string,
    options: {
      readonly status?: number;
      readonly code?: string;
      readonly retryable?: boolean;
      readonly cause?: unknown;
    } = {},
  ) {
    super(providerId, message, options);
    this.name = "WebFetchProviderError";
  }
}
