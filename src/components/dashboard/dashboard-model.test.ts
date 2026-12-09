import assert from "node:assert/strict";
import test from "node:test";

import type { StockSummary } from "../../types/market.ts";
import {
  createInitialDashboardState,
  filterStockOptions,
  hydrateDashboard,
  rankOpportunities,
  selectDashboardTicker,} from "./dashboard-model.ts";

const stocks: StockSummary[] = [
  {
    ticker: "SNDK",
    name: "Sandisk Corporation",
    sector: "Technology Hardware",
    price: 82.4,
    changePercent: 2.63,
    marketCap: 12_600_000_000,
    volume: 4_820_000,
    currency: "USD",
  },
  {
    ticker: "CRDO",
    name: "Credo Technology Group",
    sector: "Semiconductors",
    price: 163.75,
    changePercent: -1.2,
    marketCap: 29_400_000_000,
    volume: 3_260_000,
    currency: "USD",
  },
  {
    ticker: "NBIS",
    name: "Nebius Group",
    sector: "AI Infrastructure",
    price: 4.2,
    changePercent: 9.66,
    marketCap: 1_050_000_000,
    volume: 18_900_000,
    currency: "USD",
  },
];

test("initial dashboard state exposes a loading view", () => {
  assert.deepEqual(createInitialDashboardState(), {
    watchlist: [],
    activeTicker: null,
    query: "",
    loading: true,
    error: null,
  });
});

test("hydrating the dashboard selects the first watchlist ticker", () => {
  const state = hydrateDashboard(createInitialDashboardState(), stocks);

  assert.equal(state.loading, false);
  assert.equal(state.activeTicker, "SNDK");
  assert.equal(state.watchlist.length, 3);
});

test("an empty watchlist still selects a reference ticker without adding it", () => {
  const state = hydrateDashboard(createInitialDashboardState(), []);

  assert.equal(state.activeTicker, "AAPL");
  assert.deepEqual(state.watchlist, []);
});

test("search filters ticker or company name with trim and case normalization", () => {
  assert.deepEqual(
    filterStockOptions(stocks, "  credo TECHNOLOGY ").map((stock) => stock.ticker),
    ["CRDO"],
  );
  assert.deepEqual(
    filterStockOptions(stocks, "nbis").map((stock) => stock.ticker),
    ["NBIS"],
  );
  assert.deepEqual(filterStockOptions(stocks, "missing"), []);
});

test("selection can inspect a universe result without adding it to the watchlist", () => {
  const state = hydrateDashboard(createInitialDashboardState(), stocks);

  assert.equal(selectDashboardTicker(state, "NBIS").activeTicker, "NBIS");
  assert.equal(selectDashboardTicker(state, "NVDA").activeTicker, "NVDA");
});

test("opportunities derive from visible watchlist values", () => {
  assert.deepEqual(
    rankOpportunities(stocks, 2).map((stock) => stock.ticker),
    ["NBIS", "SNDK"],
  );
});
