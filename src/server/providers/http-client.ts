import { ProviderError } from "./errors.ts";

export interface ProviderHttpClientOptions {
  fetchImpl?: typeof fetch;
  timeoutMs: number;
  retryCount: number;
  delay?: (milliseconds: number) => Promise<void>;
  now?: () => number;
  circuitFailureThreshold?: number;
  circuitCooldownMs?: number;
}

const defaultDelay = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export class ProviderHttpClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly retryCount: number;
  private readonly delay: (milliseconds: number) => Promise<void>;
  private readonly now: () => number;
  private readonly circuitFailureThreshold: number;
  private readonly circuitCooldownMs: number;
  private consecutiveFailures = 0;
  private circuitOpenedAt: number | null = null;
  private queue: Promise<void> = Promise.resolve();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(options: ProviderHttpClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs;
    this.retryCount = options.retryCount;
    this.delay = options.delay ?? defaultDelay;
    this.now = options.now ?? Date.now;
    this.circuitFailureThreshold = options.circuitFailureThreshold ?? 3;
    this.circuitCooldownMs = options.circuitCooldownMs ?? 30_000;
  }

  getJson<T>(url: URL, init?: RequestInit): Promise<T> {
    const key = url.toString();
    const existing = this.inFlight.get(key);
    if (existing) return existing as Promise<T>;
    const operation = this.queue.then(() => this.getJsonWithPolicy<T>(url, init));
    this.inFlight.set(key, operation);
    this.queue = operation.then(
      () => undefined,
      () => undefined,
    );
    void operation.then(
      () => this.inFlight.delete(key),
      () => this.inFlight.delete(key),
    );
    return operation;
  }

  private async getJsonWithPolicy<T>(url: URL, init?: RequestInit): Promise<T> {
    this.assertCircuitAvailable();
    let lastError: ProviderError | null = null;

    for (let attempt = 0; attempt <= this.retryCount; attempt += 1) {
      try {
        const result = await this.fetchJsonOnce<T>(url, init);
        this.consecutiveFailures = 0;
        this.circuitOpenedAt = null;
        return result;
      } catch (error) {
        lastError = this.normalizeError(error);
        if (!lastError.retryable || attempt === this.retryCount) break;
        await this.delay(100 * 2 ** attempt);
      }
    }

    if (lastError?.retryable) this.registerFailure();
    throw lastError ?? new ProviderError("Provider request failed", { code: "NETWORK" });
  }

  private async fetchJsonOnce<T>(url: URL, init?: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort("timeout"), this.timeoutMs);
    const abortFromCaller = () => controller.abort(init?.signal?.reason);
    init?.signal?.addEventListener("abort", abortFromCaller, { once: true });

    try {
      const response = await this.fetchImpl(url, {
        ...init,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new ProviderError(`Provider HTTP ${response.status}`, {
          code: "HTTP",
          status: response.status,
          retryable: response.status === 429 || response.status >= 500,
        });
      }
      try {
        return (await response.json()) as T;
      } catch (error) {
        throw new ProviderError("Provider returned invalid JSON", {
          code: "PARSE",
          retryable: true,
          cause: error,
        });
      }
    } catch (error) {
      if (controller.signal.aborted && controller.signal.reason === "timeout") {
        throw new ProviderError("Provider request timed out", {
          code: "TIMEOUT",
          retryable: true,
          cause: error,
        });
      }
      throw error;
    } finally {
      clearTimeout(timer);
      init?.signal?.removeEventListener("abort", abortFromCaller);
    }
  }

  private normalizeError(error: unknown) {
    if (error instanceof ProviderError) return error;
    const cause = error instanceof Error ? error.cause : null;
    const code = cause && typeof cause === "object" && "code" in cause ? cause.code
      : error && typeof error === "object" && "code" in error ? error.code : null;
    if (code === "EACCES" || code === "EPERM") {
      return new ProviderError(`Provider network access denied (${code})`, {
        code: "NETWORK", retryable: false, cause: error,
      });
    }
    return new ProviderError("Provider network request failed", {
      code: "NETWORK",
      retryable: true,
      cause: error,
    });
  }

  private registerFailure() {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.circuitFailureThreshold) {
      this.circuitOpenedAt = this.now();
    }
  }

  private assertCircuitAvailable() {
    if (this.circuitOpenedAt === null) return;
    if (this.now() - this.circuitOpenedAt > this.circuitCooldownMs) return;
    throw new ProviderError("Provider circuit is temporarily open", {
      code: "CIRCUIT_OPEN",
      retryable: false,
    });
  }
}
