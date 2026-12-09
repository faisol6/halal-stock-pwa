import type {
  DataEnvelope,
  DataSourceMeta,
  ProviderPayload,
} from "../../types/data-source.ts";
import type { CacheStore, PayloadValidator } from "./contracts.ts";

const inFlightByStore = new WeakMap<CacheStore, Map<string, Promise<DataEnvelope<unknown>>>>();

export interface CacheLoadRequest<T> {
  cacheKey: string;
  store: CacheStore;
  ttlMs: number;
  validate: PayloadValidator<T>;
  fetchLive: () => Promise<ProviderPayload<T>>;
  mockFallback?: () => T | Promise<T>;
  now?: () => Date;
  isConfigurationError?: (error: unknown) => boolean;
  forceRefresh?: boolean;
}

function safeAge(nowMs: number, fetchedAt: string) {
  const fetchedAtMs = Date.parse(fetchedAt);
  if (!Number.isFinite(fetchedAtMs)) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, nowMs - fetchedAtMs);
}

function sanitizeError(error: unknown) {
  if (!(error instanceof Error)) return "Upstream provider failed";
  const message = error.message
    .replace(/https?:\/\/\S+/gi, "upstream service")
    .replace(/[\r\n]+/g, " ")
    .trim();
  return message.slice(0, 160) || "Upstream provider failed";
}

function cachedMeta(
  record: {
    provider: string;
    sourceLabel: string;
    marketTime: string | null;
    fetchedAt: string;
    isDelayed: boolean;
    warning: string | null;
  },
  status: "FRESH_CACHE" | "STALE_CACHE",
  cacheAgeMs: number,
  errorReason: string | null,
): DataSourceMeta {
  return {
    provider: record.provider,
    sourceLabel: record.sourceLabel,
    marketTime: record.marketTime,
    fetchedAt: record.fetchedAt,
    cacheAgeMs,
    isDelayed: record.isDelayed,
    status,
    warning: record.warning,
    errorReason,
  };
}

export async function loadWithCache<T>(
  request: CacheLoadRequest<T>,
): Promise<DataEnvelope<T>> {
  const current = (request.now ?? (() => new Date()))();
  const nowMs = current.getTime();
  const cached = await request.store.read(request.cacheKey, request.validate);
  const cacheAgeMs = cached
    ? safeAge(nowMs, cached.fetchedAt)
    : Number.MAX_SAFE_INTEGER;

  if (cached && cacheAgeMs <= request.ttlMs && !request.forceRefresh) {
    return {
      data: cached.payload,
      meta: cachedMeta(cached, "FRESH_CACHE", cacheAgeMs, null),
    };
  }

  let inFlight = inFlightByStore.get(request.store);
  if (!inFlight) {
    inFlight = new Map();
    inFlightByStore.set(request.store, inFlight);
  }
  const existing = inFlight.get(request.cacheKey);
  if (existing) return existing as Promise<DataEnvelope<T>>;

  const pending: Promise<DataEnvelope<T>> = (async () => {
  try {
    const live = await request.fetchLive();
    await request.store.write(request.cacheKey, {
      schemaVersion: 1,
      provider: live.provider,
      sourceLabel: live.sourceLabel,
      payload: live.data,
      marketTime: live.marketTime,
      fetchedAt: live.fetchedAt,
      isDelayed: live.isDelayed,
      warning: live.warning ?? null,
    });
    return {
      data: live.data,
      meta: {
        provider: live.provider,
        sourceLabel: live.sourceLabel,
        marketTime: live.marketTime,
        fetchedAt: live.fetchedAt,
        cacheAgeMs: 0,
        isDelayed: live.isDelayed,
        status: live.isDelayed ? "DELAYED" : "LIVE",
        warning: live.warning ?? null,
        errorReason: null,
      },
    };
  } catch (error) {
    const errorReason = sanitizeError(error);
    if (cached) {
      return {
        data: cached.payload,
        meta: cachedMeta(cached, "STALE_CACHE", cacheAgeMs, errorReason),
      };
    }

    if (request.isConfigurationError?.(error)) {
      return {
        data: null,
        meta: {
          provider: "unconfigured",
          sourceLabel: "Configuration required",
          marketTime: null,
          fetchedAt: current.toISOString(),
          cacheAgeMs: 0,
          isDelayed: false,
          status: "CONFIGURATION_REQUIRED",
          warning: null,
          errorReason,
        },
      };
    }

    if (request.mockFallback) {
      try {
        return {
          data: await request.mockFallback(),
          meta: {
            provider: "mock",
            sourceLabel: "Deterministic mock fallback",
            marketTime: null,
            fetchedAt: current.toISOString(),
            cacheAgeMs: 0,
            isDelayed: false,
            status: "MOCK_FALLBACK",
            warning: "Real provider and real cache are unavailable.",
            errorReason,
          },
        };
      } catch {
        // A fallback fixture is optional; absence must remain an explicit data state.
      }
    }

    return {
      data: null,
      meta: {
        provider: "unavailable",
        sourceLabel: "No safe data source",
        marketTime: null,
        fetchedAt: current.toISOString(),
        cacheAgeMs: 0,
        isDelayed: false,
        status: "UNAVAILABLE",
        warning: null,
        errorReason,
      },
    };
  }
  })();
  inFlight.set(request.cacheKey, pending as Promise<DataEnvelope<unknown>>);
  try {
    return await pending;
  } finally {
    if (inFlight.get(request.cacheKey) === pending) inFlight.delete(request.cacheKey);
  }
}
