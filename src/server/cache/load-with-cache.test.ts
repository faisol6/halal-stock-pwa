import assert from "node:assert/strict";
import test from "node:test";

import type {
  CacheRecord,
  CacheStore,
  PayloadValidator,
} from "./contracts.ts";
import { loadWithCache } from "./load-with-cache.ts";

interface Payload {
  value: number;
}

const isPayload = (value: unknown): value is Payload =>
  typeof value === "object" &&
  value !== null &&
  "value" in value &&
  typeof value.value === "number";

class MemoryCache implements CacheStore {
  records = new Map<string, CacheRecord<unknown>>();
  writes = 0;

  async read<T>(key: string, validate?: PayloadValidator<T>) {
    const record = this.records.get(key);
    if (!record || (validate && !validate(record.payload))) return null;
    return record as CacheRecord<T>;
  }

  async write<T>(key: string, record: CacheRecord<T>) {
    this.writes += 1;
    this.records.set(key, record);
  }
}

const now = new Date("2026-09-27T03:00:00.000Z");
const marketTime = "2026-09-27T02:59:00.000Z";

function cachedRecord(fetchedAt: string): CacheRecord<Payload> {
  return {
    schemaVersion: 1,
    provider: "Yahoo",
    sourceLabel: "Yahoo public endpoint",
    payload: { value: 41 },
    marketTime,
    fetchedAt,
    isDelayed: false,
    warning: null,
  };
}

function baseRequest(store: MemoryCache) {
  return {
    cacheKey: "quote:SNDK",
    store,
    ttlMs: 120_000,
    validate: isPayload,
    now: () => now,
    fetchLive: async () => ({
      data: { value: 42 },
      provider: "Yahoo",
      sourceLabel: "Yahoo public endpoint",
      marketTime,
      fetchedAt: now.toISOString(),
      isDelayed: false,
      warning: null,
    }),
  };
}

test("fresh cache wins without calling the provider", async () => {
  const store = new MemoryCache();
  store.records.set(
    "quote:SNDK",
    cachedRecord("2026-09-27T02:59:00.000Z"),
  );
  let providerCalls = 0;

  const result = await loadWithCache({
    ...baseRequest(store),
    fetchLive: async () => {
      providerCalls += 1;
      throw new Error("should not run");
    },
  });

  assert.equal(providerCalls, 0);
  assert.deepEqual(result.data, { value: 41 });
  assert.equal(result.meta.status, "FRESH_CACHE");
  assert.equal(result.meta.cacheAgeMs, 60_000);
  assert.equal(result.meta.marketTime, marketTime);
});

test("forced refresh bypasses a fresh cache and calls the provider", async () => {
  const store = new MemoryCache();
  store.records.set("quote:SNDK", cachedRecord("2026-09-27T02:59:00.000Z"));
  let providerCalls = 0;
  const result = await loadWithCache({
    ...baseRequest(store),
    forceRefresh: true,
    fetchLive: async () => {
      providerCalls += 1;
      return baseRequest(store).fetchLive();
    },
  });
  assert.equal(providerCalls, 1);
  assert.deepEqual(result.data, { value: 42 });
  assert.equal(result.meta.status, "LIVE");
});

test("simultaneous forced refreshes for one cache key share one provider request", async () => {
  const store = new MemoryCache();
  let providerCalls = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const request = {
    ...baseRequest(store), forceRefresh:true,
    fetchLive:async()=>{providerCalls += 1;await gate;return baseRequest(store).fetchLive();},
  };
  const first=loadWithCache(request);
  const second=loadWithCache(request);
  await new Promise((resolve)=>setImmediate(resolve));
  release();
  const results=await Promise.all([first,second]);
  assert.equal(providerCalls,1);
  assert.deepEqual(results[0],results[1]);
});

test("successful refresh writes cache and reports live or delayed state", async () => {
  const store = new MemoryCache();
  const live = await loadWithCache(baseRequest(store));

  assert.deepEqual(live.data, { value: 42 });
  assert.equal(live.meta.status, "LIVE");
  assert.equal(live.meta.marketTime, marketTime);
  assert.equal(store.writes, 1);

  const delayed = await loadWithCache({
    ...baseRequest(new MemoryCache()),
    fetchLive: async () => ({
      ...(await baseRequest(store).fetchLive()),
      isDelayed: true,
    }),
  });
  assert.equal(delayed.meta.status, "DELAYED");
});

test("failed refresh returns stale real data with age and reason", async () => {
  const store = new MemoryCache();
  store.records.set(
    "quote:SNDK",
    cachedRecord("2026-09-27T02:55:00.000Z"),
  );

  const result = await loadWithCache({
    ...baseRequest(store),
    fetchLive: async () => {
      throw new Error("network unavailable");
    },
  });

  assert.deepEqual(result.data, { value: 41 });
  assert.equal(result.meta.status, "STALE_CACHE");
  assert.equal(result.meta.cacheAgeMs, 300_000);
  assert.equal(result.meta.errorReason, "network unavailable");
  assert.equal(result.meta.marketTime, marketTime);
});

test("mock is used only after live and real cache are unavailable", async () => {
  const result = await loadWithCache({
    ...baseRequest(new MemoryCache()),
    fetchLive: async () => {
      throw new Error("offline");
    },
    mockFallback: () => ({ value: 7 }),
  });

  assert.deepEqual(result.data, { value: 7 });
  assert.equal(result.meta.status, "MOCK_FALLBACK");
  assert.equal(result.meta.provider, "mock");
  assert.equal(result.meta.errorReason, "offline");
});

test("unavailable is returned when no safe data source exists", async () => {
  const result = await loadWithCache({
    ...baseRequest(new MemoryCache()),
    fetchLive: async () => {
      throw new Error("offline");
    },
  });

  assert.equal(result.data, null);
  assert.equal(result.meta.status, "UNAVAILABLE");
  assert.equal(result.meta.errorReason, "offline");
});

test("a missing mock fixture degrades to unavailable instead of escaping", async () => {
  const result = await loadWithCache({
    cacheKey: "missing-mock",
    store: new MemoryCache(),
    ttlMs: 1,
    validate: isPayload,
    fetchLive: async () => { throw new Error("network down"); },
    mockFallback: async () => { throw new Error("fixture not found"); },
    now: () => now,
  });
  assert.equal(result.meta.status, "UNAVAILABLE");
  assert.equal(result.data, null);
});

test("missing provider configuration is explicit when no real cache exists", async () => {
  const result = await loadWithCache({
    ...baseRequest(new MemoryCache()),
    fetchLive: async () => {
      throw new Error("SEC user agent missing");
    },
    isConfigurationError: () => true,
  });

  assert.equal(result.data, null);
  assert.equal(result.meta.status, "CONFIGURATION_REQUIRED");
  assert.equal(result.meta.errorReason, "SEC user agent missing");
});
