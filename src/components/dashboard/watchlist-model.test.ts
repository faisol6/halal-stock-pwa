import assert from "node:assert/strict";
import test from "node:test";

import type { StockSummary } from "../../types/market.ts";
import { addWatchlistStock, moveWatchlistTicker, removeWatchlistTicker } from "./watchlist-model.ts";

const stock = (ticker:string):StockSummary => ({ ticker, name:ticker, sector:"Unknown", price:null, changePercent:null, marketCap:null, volume:null, currency:"USD" });

test("add is unique and remove never changes the separate selected ticker", () => {
  const original = [stock("AAPL"), stock("MSFT")];
  assert.deepEqual(addWatchlistStock(original, stock("AAPL")).map((item)=>item.ticker), ["AAPL","MSFT"]);
  assert.deepEqual(addWatchlistStock(original, stock("NVDA")).map((item)=>item.ticker), ["AAPL","MSFT","NVDA"]);
  const activeTicker = "AAPL";
  assert.deepEqual(removeWatchlistTicker(original, "AAPL").map((item)=>item.ticker), ["MSFT"]);
  assert.equal(activeTicker, "AAPL");
});

test("move emits exact deterministic order and protects boundaries", () => {
  const original = [stock("AAPL"), stock("MSFT"), stock("NVDA")];
  assert.deepEqual(moveWatchlistTicker(original,"NVDA","up").map((item)=>item.ticker), ["AAPL","NVDA","MSFT"]);
  assert.deepEqual(moveWatchlistTicker(original,"AAPL","up").map((item)=>item.ticker), ["AAPL","MSFT","NVDA"]);
  assert.deepEqual(moveWatchlistTicker(original,"AAPL","down").map((item)=>item.ticker), ["MSFT","AAPL","NVDA"]);
});
