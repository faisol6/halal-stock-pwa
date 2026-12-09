import assert from "node:assert/strict";
import test from "node:test";
import type { CacheRecord, CacheStore } from "./cache/contracts.ts";
import { createFxService, parseYahooFxChart } from "./fx-service.ts";

class MemoryStore implements CacheStore {
  private readonly entries = new Map<string, CacheRecord<unknown>>();
  async read<T>(key: string) { return (this.entries.get(key) as CacheRecord<T> | undefined) ?? null; }
  async write<T>(key: string, record: CacheRecord<T>) { this.entries.set(key, record); }
}

test("parseYahooFxChart extracts regularMarketPrice and falls back to latest close", () => {
  const now = new Date("2026-11-28T10:00:00.000Z");
  const fromMeta = parseYahooFxChart({
    chart: { result: [{ meta: { regularMarketPrice: 34.256, regularMarketTime: 1795850000 }, indicators: { quote: [{ close: [34.1] }] } }] },
  }, now);
  assert.equal(fromMeta.rate, 34.26);
  assert.equal(fromMeta.pair, "USD/THB");

  const fromClose = parseYahooFxChart({
    chart: { result: [{ meta: {}, indicators: { quote: [{ close: [33.9, 34.42] }] } }] },
  }, now);
  assert.equal(fromClose.rate, 34.42);

  assert.throws(() => parseYahooFxChart({ chart: { result: [{ meta: { regularMarketPrice: 500 } }] } }, now));
});

test("createFxService caches live USD/THB rate and falls back to stale cache on outage", async () => {
  let calls = 0;
  let now = new Date("2026-11-28T10:00:00.000Z");
  let fail = false;
  const service = createFxService({
    store: new MemoryStore(),
    now: () => now,
    http: {
      async getJson() {
        calls += 1;
        if (fail) throw new Error("network down");
        return { chart: { result: [{ meta: { regularMarketPrice: 34.5, regularMarketTime: 1795850000 } }] } } as never;
      },
    },
  });

  const first = await service.getUsdThb();
  assert.equal(first.data?.rate, 34.5);
  assert.equal(calls, 1);

  const cached = await service.getUsdThb();
  assert.equal(cached.meta.status, "FRESH_CACHE");
  assert.equal(calls, 1);

  now = new Date("2026-11-28T12:30:00.000Z");
  fail = true;
  const stale = await service.getUsdThb();
  assert.equal(stale.meta.status, "STALE_CACHE");
  assert.equal(stale.data?.rate, 34.5);
});
