import assert from "node:assert/strict";
import test from "node:test";
import type { PriceZonesResponse } from "../../server/price-zones-service.ts";
import { fetchLevels, invalidateLevelsCache, peekLevelsCache } from "./levels-cache.ts";

const sample = (symbol: string) => ({ symbol, mode: "swing" } as unknown as PriceZonesResponse);

test("fetchLevels deduplicates concurrent requests and serves subsequent reads from cache", async () => {
  invalidateLevelsCache();
  let calls = 0;
  const fakeFetch: typeof fetch = async (input) => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    const symbol = new URL(String(input), "http://local").searchParams.get("symbol") ?? "AAPL";
    return Response.json(sample(symbol));
  };

  const [a, b] = await Promise.all([
    fetchLevels("nvda", "swing", { fetchImpl: fakeFetch }),
    fetchLevels("NVDA", "swing", { fetchImpl: fakeFetch }),
  ]);
  assert.equal(calls, 1);
  assert.equal(a.symbol, "NVDA");
  assert.equal(b.symbol, "NVDA");
  assert.equal(peekLevelsCache("NVDA", "swing")?.symbol, "NVDA");

  const c = await fetchLevels("NVDA", "swing", { fetchImpl: fakeFetch });
  assert.equal(c, a);
  assert.equal(calls, 1);

  await fetchLevels("NVDA", "swing", { force: true, fetchImpl: fakeFetch });
  assert.equal(calls, 2);

  invalidateLevelsCache("NVDA");
  assert.equal(peekLevelsCache("NVDA", "swing"), null);
});

test("aborting one caller does not cancel another concurrent caller", async () => {
  invalidateLevelsCache();
  const fakeFetch: typeof fetch = async () => {
    await new Promise((r) => setTimeout(r, 25));
    return Response.json(sample("AAPL"));
  };
  const controller = new AbortController();
  const first = fetchLevels("AAPL", "swing", { signal: controller.signal, fetchImpl: fakeFetch });
  const second = fetchLevels("AAPL", "swing", { fetchImpl: fakeFetch });
  controller.abort();

  await assert.rejects(first, { name: "AbortError" });
  const result = await second;
  assert.equal(result.symbol, "AAPL");
});
