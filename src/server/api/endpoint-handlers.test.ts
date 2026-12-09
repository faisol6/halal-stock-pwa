import assert from "node:assert/strict";
import test from "node:test";

import type { LiveTerminalService } from "../../services/live/contracts.ts";
import type { DataSourceMeta } from "../../types/data-source.ts";
import { createEndpointHandlers, createUniverseSearchHandler, createWatchlistHandlers } from "./endpoint-handlers.ts";

const meta = (status: DataSourceMeta["status"] = "LIVE"): DataSourceMeta => ({
  provider:"test", sourceLabel:"test", marketTime:"2026-09-27T10:00:00Z", fetchedAt:"2026-09-27T10:00:00Z",
  cacheAgeMs:0, isDelayed:false, status, warning:null, errorReason:null,
});

function stub() {
  const calls: string[] = [];
  const value = (data: unknown, status: DataSourceMeta["status"] = "LIVE") => Promise.resolve({ data, meta:meta(status) });
  const service = {
    searchStocks:(q:string)=>{calls.push(`search:${q}`); return value([]);}, getWatchlist:()=>value([]),
    getQuote:(s:string)=>{calls.push(`quote:${s}`); return value({ticker:s});},
    getHistory:(s:string,i:string,r:string)=>{calls.push(`history:${s}:${i}:${r}`); return value([]);},
    listCatalysts:(s:string)=>{calls.push(`news:${s}`); return value([]);}, getFundamentals:(s:string)=>{calls.push(`fund:${s}`); return value(null,"CONFIGURATION_REQUIRED");},
    analyze:(request:unknown)=>{calls.push(`analysis:${JSON.stringify(request)}`); return value({symbol:"AAPL"});},
  } as unknown as LiveTerminalService;
  return { service, calls };
}

test("invalid endpoint queries return 400 without calling providers", async () => {
  const { service, calls } = stub();
  const handlers = createEndpointHandlers(service);
  const requests: Array<Promise<Response>> = [
    handlers.quote(new Request("http://local/api/live/quote")),
    handlers.history(new Request("http://local/api/live/history?symbol=AAPL&interval=2m&range=5d")),
    handlers.analysis(new Request("http://local/api/live/analysis?symbol=AAPL&mode=day&portfolioUsd=0&riskPercent=5")),
  ];
  for (const response of await Promise.all(requests)) assert.equal(response.status, 400);
  assert.deepEqual(calls, []);
});

test("valid queries are normalized and return JSON envelopes", async () => {
  const { service, calls } = stub();
  const response = await createEndpointHandlers(service).history(new Request("http://local/api/live/history?symbol=aapl&interval=5m&range=5d"));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  assert.deepEqual(calls, ["history:AAPL:5m:5d"]);
});

test("history accepts ytd and rejects an unknown range", async () => {
  const { service, calls } = stub();
  const handlers = createEndpointHandlers(service);

  const valid = await handlers.history(new Request("http://local/api/live/history?symbol=aapl&interval=1d&range=ytd"));
  const invalid = await handlers.history(new Request("http://local/api/live/history?symbol=aapl&interval=1d&range=all"));

  assert.equal(valid.status, 200);
  assert.equal(invalid.status, 400);
  assert.deepEqual(calls, ["history:AAPL:1d:ytd"]);
});

test("configuration-required maps to 424 and unavailable maps to 503", async () => {
  const { service } = stub();
  const handlers = createEndpointHandlers(service);
  assert.equal((await handlers.fundamentals(new Request("http://local/api/live/fundamentals?symbol=AAPL"))).status, 424);
  service.getQuote = async () => ({ data:null, meta:meta("UNAVAILABLE") });
  assert.equal((await handlers.quote(new Request("http://local/api/live/quote?symbol=AAPL"))).status, 503);
});

test("unexpected provider detail is hidden", async () => {
  const { service } = stub();
  service.getQuote = async () => { throw new Error("secret https://upstream.invalid/token"); };
  const response = await createEndpointHandlers(service).quote(new Request("http://local/api/live/quote?symbol=AAPL"));
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /secret|upstream\.invalid/);
});

test("universe search validates q and forwards refresh", async () => {
  const calls: Array<[string, boolean]> = [];
  const handler = createUniverseSearchHandler({
    search: (query: string, refresh?: boolean) => {
      calls.push([query, refresh ?? false]);
      return Promise.resolve({ data:[], meta:meta("FRESH_CACHE") });
    },
  });

  assert.equal((await handler(new Request("http://local/api/live/universe/search"))).status, 400);
  assert.equal((await handler(new Request("http://local/api/live/universe/search?q=nvda&refresh=1"))).status, 200);
  assert.deepEqual(calls, [["nvda", true]]);
});

test("watchlist handlers expose list, add, remove, and exact reorder", async () => {
  const calls: string[] = [];
  const response = () => Promise.resolve({ data:[], meta:meta("FRESH_CACHE") });
  const handlers = createWatchlistHandlers({
    list: () => { calls.push("list"); return response(); },
    add: (ticker: string) => { calls.push(`add:${ticker}`); return response(); },
    remove: (ticker: string) => { calls.push(`remove:${ticker}`); return response(); },
    reorder: (tickers: string[]) => { calls.push(`reorder:${tickers.join(",")}`); return response(); },
  });

  assert.equal((await handlers.get()).status, 200);
  assert.equal((await handlers.post(new Request("http://local/api/live/watchlist", { method:"POST", body:JSON.stringify({ ticker:"nvda" }) }))).status, 201);
  assert.equal((await handlers.delete(new Request("http://local/api/live/watchlist", { method:"DELETE", body:JSON.stringify({ ticker:"NVDA" }) }))).status, 200);
  assert.equal((await handlers.patch(new Request("http://local/api/live/watchlist", { method:"PATCH", body:JSON.stringify({ tickers:["MSFT","AAPL"] }) }))).status, 200);
  assert.deepEqual(calls, ["list", "add:NVDA", "remove:NVDA", "reorder:MSFT,AAPL"]);
});

test("watchlist mutation bodies reject malformed JSON and invalid membership", async () => {
  let called = false;
  const response = () => { called = true; return Promise.resolve({ data:[], meta:meta() }); };
  const handlers = createWatchlistHandlers({ list:response, add:response, remove:response, reorder:response });

  const malformed = await handlers.post(new Request("http://local/api/live/watchlist", { method:"POST", body:"{" }));
  const badTicker = await handlers.delete(new Request("http://local/api/live/watchlist", { method:"DELETE", body:JSON.stringify({ ticker:"../bad" }) }));
  const badOrder = await handlers.patch(new Request("http://local/api/live/watchlist", { method:"PATCH", body:JSON.stringify({ tickers:"AAPL" }) }));

  assert.deepEqual([malformed.status, badTicker.status, badOrder.status], [400, 400, 400]);
  assert.equal(called, false);
});
test("daily history accepts a two-year lookback for research context",async()=>{
 const {service,calls}=stub();
 const response=await createEndpointHandlers(service).history(new Request("http://local/api/live/history?symbol=nvda&interval=1d&range=2y"));
 assert.equal(response.status,200);assert.deepEqual(calls,["history:NVDA:1d:2y"]);
});
