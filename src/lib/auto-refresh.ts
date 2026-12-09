/**
 * Automatic price refresh rules for the dashboard.
 * Prices come from a free, unofficial endpoint, so polling stays modest:
 * only while the US market is open and the window is visible, slower for long watchlists,
 * and backing off after failures so a blocked or offline provider is not hammered.
 */
export const AUTO_REFRESH = {
  quoteMs: 15_000,
  /** A long watchlist means one request per ticker; above this size it refreshes less often. */
  watchlistFastLimit: 20,
  watchlistSlowMs: 60_000,
  maxBackoffMs: 120_000,
} as const;

export type AutoRefreshPause = "HIDDEN" | "MARKET_CLOSED" | null;

export function pauseReason(input: { visible: boolean; marketOpen: boolean }): AutoRefreshPause {
  if (!input.marketOpen) return "MARKET_CLOSED";
  if (!input.visible) return "HIDDEN";
  return null;
}

/** 15 s normally; doubles after each failure in a row, capped at 2 minutes. */
export function nextDelayMs(failures: number, baseMs: number = AUTO_REFRESH.quoteMs) {
  const steps = Math.max(0, Math.min(10, Math.floor(failures)));
  return Math.min(AUTO_REFRESH.maxBackoffMs, baseMs * 2 ** steps);
}

export function watchlistIntervalMs(count: number) {
  return count > AUTO_REFRESH.watchlistFastLimit ? AUTO_REFRESH.watchlistSlowMs : AUTO_REFRESH.quoteMs;
}

export const PAUSE_TEXT: Record<Exclude<AutoRefreshPause, null>, string> = {
  MARKET_CLOSED: "หยุดอัปเดตอัตโนมัติ · ตลาดสหรัฐปิด",
  HIDDEN: "หยุดชั่วคราว · หน้าต่างถูกพับ",
};
