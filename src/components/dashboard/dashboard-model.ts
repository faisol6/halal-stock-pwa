import type { StockSummary } from "../../types/market.ts";

export const DEFAULT_REFERENCE_TICKER = "AAPL";

export interface DashboardState {
  watchlist: StockSummary[];
  activeTicker: string | null;
  query: string;
  loading: boolean;
  error: string | null;
}

export function createInitialDashboardState(): DashboardState {
  return {
    watchlist: [],
    activeTicker: null,
    query: "",
    loading: true,
    error: null,
  };
}

export function hydrateDashboard(state: DashboardState, stocks: StockSummary[]) {
  return {
    ...state,
    watchlist: stocks.map((stock) => ({ ...stock })),
    activeTicker:
      state.activeTicker ?? stocks[0]?.ticker ?? DEFAULT_REFERENCE_TICKER,
    loading: false,
    error: null,
  };
}

export function filterStockOptions(stocks: StockSummary[], query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return stocks;
  }

  return stocks.filter(
    (stock) =>
      stock.ticker.toLowerCase().includes(normalized) ||
      stock.name.toLowerCase().includes(normalized),
  );
}

export function selectDashboardTicker(state: DashboardState, ticker: string) {
  const normalized = ticker.trim().toUpperCase();
  return /^[A-Z][A-Z0-9.-]{0,9}$/.test(normalized)
    ? { ...state, activeTicker: normalized }
    : state;
}

export function rankOpportunities(stocks: StockSummary[], limit = 3) {
  return [...stocks]
    .filter((stock)=>stock.price!==null&&stock.changePercent!==null&&stock.volume!==null)
    .sort((left, right) => (right.changePercent ?? 0) - (left.changePercent ?? 0))
    .slice(0, Math.max(0, limit));
}
