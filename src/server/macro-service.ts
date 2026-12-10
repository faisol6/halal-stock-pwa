import { BLS_SERIES, buildMacroView, parseBls, type MacroView, type SeriesMap } from "../lib/macro.ts";
import { loadWithCache } from "./cache/load-with-cache.ts";
import { FileCacheStore } from "./cache/file-cache-store.ts";
import { loadServerConfig } from "./config.ts";
import type { DataSourceMeta } from "../types/data-source.ts";

export interface MacroResponse { view: MacroView | null; meta: DataSourceMeta; source: string }
export const BLS_DATA_URL = "https://api.bls.gov/publicAPI/v1/timeseries/data/";

const store = new FileCacheStore(loadServerConfig().cacheDirectory);
const isSeriesMap = (value: unknown): value is SeriesMap => typeof value === "object" && value !== null && Object.values(value).every((list) => Array.isArray(list));

/** One POST for all series. The keyless BLS API allows few calls per day, hence the 12-hour cache. */
async function fetchSeries(now: Date): Promise<SeriesMap> {
  const year = now.getUTCFullYear();
  const response = await fetch(BLS_DATA_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ seriesid: Object.values(BLS_SERIES), startyear: String(year - 2), endyear: String(year) }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`BLS responded ${response.status}`);
  const json = await response.json() as { status?: string; message?: string[] };
  if (json.status !== "REQUEST_SUCCEEDED") throw new Error(`BLS: ${json.message?.join("; ") || json.status || "request failed"}`);
  const map = parseBls(json);
  if (!map.cpi || !map.payrolls) throw new Error("BLS response missing CPI or payrolls");
  return map;
}

/** Shorter TTL during the 1st–16th of the month when Jobs and CPI releases drop, avoiding stale 12h reads after 8:30 ET. */
function macroCacheTtlMs(now: Date): number {
  const day = now.getUTCDate();
  return day <= 16 ? 2 * 3_600_000 : 12 * 3_600_000;
}

export async function loadMacro(forceRefresh = false): Promise<MacroResponse> {
  const now = () => new Date();
  // No mock fallback: invented inflation or jobs numbers would be worse than none.
  const result = await loadWithCache({
    cacheKey: "bls:macro:v1",
    store,
    ttlMs: macroCacheTtlMs(now()),
    validate: isSeriesMap,
    now,
    forceRefresh,
    fetchLive: async () => ({
      data: await fetchSeries(now()),
      provider: "BLS",
      sourceLabel: "U.S. Bureau of Labor Statistics data API",
      marketTime: null,
      fetchedAt: now().toISOString(),
      isDelayed: false,
      warning: null,
    }),
  });
  return { view: result.data ? buildMacroView(result.data) : null, meta: result.meta, source: "https://www.bls.gov/" };
}
