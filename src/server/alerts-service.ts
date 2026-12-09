import { computeAlerts, sortAlerts, type Alert } from "../lib/alerts.ts";
import { loadPriceZones } from "./price-zones-service.ts";
import type { HalalReview } from "../types/portfolio.ts";

const MAX_TICKERS = 40;
const nyDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
export interface AlertsResult { alerts: Alert[]; checked: number; failed: string[]; checkedAt: string }

/** Stateless Watchlist zone & checklist alerts (no server-side portfolio or stop-loss state). */
export async function checkAlerts(
  tickersInput: string[],
  reviews: Record<string, HalalReview | undefined> = {},
  now = new Date(),
): Promise<AlertsResult> {
  const tickers = [...new Set(tickersInput)].slice(0, MAX_TICKERS);
  const day = nyDay.format(now);
  const alerts: Alert[] = [], failed: string[] = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(3, tickers.length) }, async () => {
    while (cursor < tickers.length) {
      const ticker = tickers[cursor++];
      try {
        const r = await loadPriceZones(ticker, "swing", reviews[ticker] ?? null);
        const fresh = ["LIVE", "DELAYED", "FRESH_CACHE"].includes(r.meta.status);
        alerts.push(...computeAlerts({
          ticker,
          price: fresh ? r.price : null,
          priceTime: r.evaluatedAt,
          stop: null,
          zones: r.assessment?.zones.map((z) => ({ index: z.index, low: z.low, high: z.high, distancePct: z.distancePct })) ?? [],
          overall: r.assessment?.overall ?? null,
        }, day));
      } catch {
        failed.push(ticker);
      }
    }
  }));
  return { alerts: sortAlerts(alerts), checked: tickers.length, failed, checkedAt: now.toISOString() };
}
