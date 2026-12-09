import assert from "node:assert/strict";
import test from "node:test";

import { DataNotFoundError, mockDataServices } from "./index.ts";

test("searches tickers without case sensitivity", async () => {
  const results = await mockDataServices.market.searchStocks("sndk");

  assert.deepEqual(results.map((stock) => stock.ticker), ["SNDK"]);
});

test("trims company-name searches", async () => {
  const results = await mockDataServices.market.searchStocks("  credo technology  ");

  assert.deepEqual(results.map((stock) => stock.ticker), ["CRDO"]);
});

test("returns no results for an unmatched query", async () => {
  const results = await mockDataServices.market.searchStocks("not-a-stock");

  assert.deepEqual(results, []);
});

test("provides a varied default watchlist", async () => {
  const stocks = await mockDataServices.market.getWatchlist();
  const prices = stocks.map((stock) => stock.price).filter((price): price is number => price !== null);

  assert.ok(stocks.length >= 4);
  assert.ok(Math.min(...prices) < 5);
  assert.ok(Math.max(...prices) > 100);
});

test("returns ticker-specific quote, history, and filings inputs", async () => {
  const [quote, history, halalInput] = await Promise.all([
    mockDataServices.market.getQuote("SNDK"),
    mockDataServices.market.getHistory("SNDK"),
    mockDataServices.filings.getHalalInput("SNDK"),
  ]);

  assert.equal(quote.ticker, "SNDK");
  assert.equal(history.length, 64);
  assert.equal(halalInput.ticker, "SNDK");
});

test("filters catalysts by ticker, category, sentiment, impact, and hot state", async () => {
  const items = await mockDataServices.news.listCatalysts({
    ticker: "NBIS",
    category: "PARTNERSHIP",
    sentiment: "POSITIVE",
    impact: "HIGH",
    hot: true,
  });

  assert.ok(items.length > 0);
  assert.ok(items.every((item) => item.tickers.includes("NBIS")));
  assert.ok(items.every((item) => item.category === "PARTNERSHIP"));
  assert.ok(items.every((item) => item.sentiment === "POSITIVE"));
  assert.ok(items.every((item) => item.impact === "HIGH"));
  assert.ok(items.every((item) => item.hot));
});

test("rejects unknown tickers with DataNotFoundError", async () => {
  await assert.rejects(
    () => mockDataServices.market.getQuote("NOPE"),
    (error: unknown) =>
      error instanceof DataNotFoundError && error.message.includes("NOPE"),
  );
});
