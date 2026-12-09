import { encodeManualHalalParam, readPwaData } from "../../lib/client-store.ts";
import type { PriceZonesResponse } from "../../server/price-zones-service.ts";

const LEVELS_CACHE_TTL_MS = 60_000;

interface CacheEntry {
  data: PriceZonesResponse;
  storedAt: number;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<PriceZonesResponse>>();

function cacheKey(symbol: string, mode: "day" | "swing") {
  return `${symbol.trim().toUpperCase()}:${mode}`;
}

function abortError() {
  return new DOMException("Aborted", "AbortError");
}

function withSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => { signal.removeEventListener("abort", onAbort); resolve(value); },
      (error) => { signal.removeEventListener("abort", onAbort); reject(error); },
    );
  });
}

export function peekLevelsCache(symbol: string, mode: "day" | "swing", nowMs = Date.now()): PriceZonesResponse | null {
  const entry = cache.get(cacheKey(symbol, mode));
  if (!entry || nowMs < entry.storedAt || nowMs >= entry.expiresAt) return null;
  return entry.data;
}

export function invalidateLevelsCache(symbol?: string) {
  if (!symbol) {
    cache.clear();
    return;
  }
  const prefix = `${symbol.trim().toUpperCase()}:`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

export function fetchLevels(
  symbol: string,
  mode: "day" | "swing" = "swing",
  options?: { force?: boolean; signal?: AbortSignal; fetchImpl?: typeof fetch },
): Promise<PriceZonesResponse> {
  const ticker = symbol.trim().toUpperCase();
  const key = cacheKey(ticker, mode);
  if (options?.signal?.aborted) return Promise.reject(abortError());

  if (!options?.force) {
    const cached = peekLevelsCache(ticker, mode);
    if (cached) return Promise.resolve(cached);
    const pending = inflight.get(key);
    if (pending) return withSignal(pending, options?.signal);
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const localReview = typeof window === "undefined"
    ? null
    : readPwaData().halalReviews.find((item) => item.ticker === ticker) ?? null;
  const encodedReview = encodeManualHalalParam(localReview);
  const query = new URLSearchParams({
    symbol: ticker,
    mode,
    ...(options?.force ? { refresh: "1" } : {}),
    ...(encodedReview ? { review: encodedReview } : {}),
  });
  const task = fetchImpl(`/api/live/levels?${query.toString()}`)
    .then(async (response) => {
      if (!response.ok) throw new Error("โหลดโซนราคาไม่สำเร็จ");
      const data = (await response.json()) as PriceZonesResponse;
      const nowMs = Date.now();
      cache.set(key, { data, storedAt: nowMs, expiresAt: nowMs + LEVELS_CACHE_TTL_MS });
      return data;
    })
    .finally(() => {
      if (inflight.get(key) === task) inflight.delete(key);
    });

  inflight.set(key, task);
  return withSignal(task, options?.signal);
}
