export type ProviderErrorCode =
  | "TIMEOUT"
  | "HTTP"
  | "NETWORK"
  | "PARSE"
  | "CIRCUIT_OPEN"
  | "CONFIGURATION"
  | "INVALID_DATA";

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly retryable: boolean;
  readonly status: number | null;

  constructor(
    message: string,
    options: {
      code: ProviderErrorCode;
      retryable?: boolean;
      status?: number | null;
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = "ProviderError";
    this.code = options.code;
    this.retryable = options.retryable ?? false;
    this.status = options.status ?? null;
  }
}

export class ProviderConfigurationError extends ProviderError {
  constructor(message: string) {
    super(message, { code: "CONFIGURATION" });
    this.name = "ProviderConfigurationError";
  }
}
