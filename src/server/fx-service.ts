import type { DataEnvelope } from "../types/data-source.ts";
import { FileCacheStore } from "./cache/file-cache-store.ts";
import type { CacheStore } from "./cache/contracts.ts";
import { loadWithCache } from "./cache/load-with-cache.ts";
import { loadServerConfig } from "./config.ts";
import { ProviderHttpClient } from "./providers/http-client.ts";

export interface FxRatePayload {
  pair: "USD/THB";
  rate: number;
  asOf: string;
}

const YAHOO_FX_URL = new URL("https://query1.finance.yahoo.com/v8/finance/chart/THB=X?interval=1d&range=5d");
const FX_TTL_MS = 60 * 60_000; // 1 hour
const FX_CACHE_KEY = "fx:USD-THB";

function isValidFxPayload(value: unknown): value is FxRatePayload {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return v.pair === "USD/THB" && typeof v.rate === "number" && Number.isFinite(v.rate) && v.rate > 10 && v.rate < 100 && typeof v.asOf === "string";
}

export function parseYahooFxChart(raw: unknown, now: Date): FxRatePayload {
  const root = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
  const chart = root && typeof root.chart === "object" && root.chart !== null ? (root.chart as Record<string, unknown>) : null;
  const first = Array.isArray(chart?.result) && chart.result[0] && typeof chart.result[0] === "object"
    ? (chart.result[0] as Record<string, unknown>)
    : null;
  const meta = first && typeof first.meta === "object" && first.meta !== null ? (first.meta as Record<string, unknown>) : null;
  const indicators = first && typeof first.indicators === "object" && first.indicators !== null ? (first.indicators as Record<string, unknown>) : null;
  const quote = Array.isArray(indicators?.quote) && indicators.quote[0] && typeof indicators.quote[0] === "object"
    ? (indicators.quote[0] as Record<string, unknown>)
    : null;
  const closes = Array.isArray(quote?.close) ? quote.close.filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0) : [];

  const price = typeof meta?.regularMarketPrice === "number" && Number.isFinite(meta.regularMarketPrice) && meta.regularMarketPrice > 0
    ? meta.regularMarketPrice
    : closes.at(-1) ?? null;

  if (price === null || !(price > 10 && price < 100)) {
    throw new Error("Invalid USD/THB rate returned by Yahoo Finance");
  }
  const marketSeconds = typeof meta?.regularMarketTime === "number" && Number.isFinite(meta.regularMarketTime) ? meta.regularMarketTime : null;
  const asOf = marketSeconds ? new Date(marketSeconds * 1000).toISOString() : now.toISOString();
  return { pair: "USD/THB", rate: Number(price.toFixed(2)), asOf };
}

export function createFxService(dependencies: {
  http: Pick<ProviderHttpClient, "getJson">;
  store: CacheStore;
  now?: () => Date;
}) {
  const now = dependencies.now ?? (() => new Date());
  return {
    getUsdThb(forceRefresh = false): Promise<DataEnvelope<FxRatePayload>> {
      return loadWithCache<FxRatePayload>({
        cacheKey: FX_CACHE_KEY,
        store: dependencies.store,
        ttlMs: FX_TTL_MS,
        validate: isValidFxPayload,
        forceRefresh,
        now,
        fetchLive: async () => {
          const current = now();
          const data = parseYahooFxChart(await dependencies.http.getJson<unknown>(YAHOO_FX_URL), current);
          return {
            data,
            provider: "Yahoo Finance",
            sourceLabel: "Yahoo Finance · THB=X",
            marketTime: data.asOf,
            fetchedAt: current.toISOString(),
            isDelayed: true,
            warning: "อัตราแลกเปลี่ยนอ้างอิงจาก Yahoo Finance (THB=X) — อัตราแลกจริงของโบรกเกอร์อาจต่างเล็กน้อย",
          };
        },
      });
    },
  };
}

const config = loadServerConfig();
export const fxService = createFxService({
  http: new ProviderHttpClient({ timeoutMs: config.upstreamTimeoutMs, retryCount: config.retryCount }),
  store: new FileCacheStore(config.cacheDirectory),
});
