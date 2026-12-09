import { buildCalendar, type CalendarEvent } from "../lib/event-calendar.ts";
import { buildEarningsOutlook } from "../lib/earnings-calendar.ts";
import { fedService } from "./fed-service.ts";
import { loadMacro } from "./macro-service.ts";
import { liveTerminalService } from "./terminal-service.ts";

const REAL = new Set(["LIVE", "DELAYED", "FRESH_CACHE", "STALE_CACHE"]);
const MAX_TICKERS = 40;

export interface CalendarResponse {
  events: CalendarEvent[];
  generatedAt: string;
  missing: { fed: boolean; macro: boolean; earnings: string[] };
  truncated: boolean;
}

/** Fed, BLS and earnings of the provided Watchlist stocks for the next 45 days. */
export async function loadCalendar(watchlistTickers: string[] = [], now = new Date()): Promise<CalendarResponse> {
  const [fed, macro] = await Promise.all([
    fedService.getFedOutlook().catch(() => null),
    loadMacro().catch(() => null),
  ]);
  const all = [...new Set(watchlistTickers)];
  const tickers = all.slice(0, MAX_TICKERS);
  const earnings: Parameters<typeof buildCalendar>[0]["earnings"] = [];
  const missing: string[] = [];

  for (let i = 0; i < tickers.length; i += 4) {
    await Promise.all(tickers.slice(i, i + 4).map(async (ticker) => {
      const reports = await liveTerminalService.getEarningsReports(ticker).catch(() => null);
      const usable = reports?.data && REAL.has(reports.meta.status) && reports.data.ticker === ticker ? reports.data.reports : null;
      const outlook = buildEarningsOutlook({ reports: usable, scheduled: [], now });
      if (outlook.nextDate && outlook.status !== "UNKNOWN") {
        earnings.push({ ticker, held: false, status: outlook.status, date: outlook.nextDate, windowStart: outlook.windowStart, windowEnd: outlook.windowEnd });
      } else {
        missing.push(ticker);
      }
    }));
  }

  const events = buildCalendar({
    now,
    fed: fed?.outlook?.upcoming ?? [],
    macro: macro?.view?.nextReleases ?? [],
    earnings,
  });

  return {
    events,
    generatedAt: now.toISOString(),
    missing: { fed: !fed?.outlook, macro: !macro?.view, earnings: missing.sort() },
    truncated: all.length > tickers.length,
  };
}
