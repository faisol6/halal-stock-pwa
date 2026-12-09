import { buildStrengthView, rankStrength, relativeLine, horizonReturns, sectorEtfForSic, type StrengthRankRow, type StrengthView } from "../lib/relative-strength.ts";
import { validateTicker } from "./config.ts";
import { liveTerminalService } from "./terminal-service.ts";
import type { DataEnvelope } from "../types/data-source.ts";
import type { OhlcvBar } from "../types/market.ts";

const REAL = new Set(["LIVE", "DELAYED", "FRESH_CACHE", "STALE_CACHE"]);
const MAX_RANKED = 40;

async function dailyBars(symbol: string): Promise<OhlcvBar[] | null> {
  try {
    const envelope: DataEnvelope<OhlcvBar[]> = await liveTerminalService.getHistory(symbol, "1d", "1y");
    return envelope.data?.length && REAL.has(envelope.meta.status) ? envelope.data : null;
  } catch { return null; }
}

async function sicFor(ticker: string): Promise<number | null> {
  try {
    const envelope = await liveTerminalService.getFundamentals(ticker);
    const match = JSON.stringify(envelope.data ?? "").match(/SIC (\d{3,4})/);
    return match ? Number(match[1]) : null;
  } catch { return null; }
}

export interface StrengthResponse { view: StrengthView | null; sector: { symbol: string; label: string } | null; message: string | null }

export async function loadStrength(symbol: string): Promise<StrengthResponse> {
  const ticker = validateTicker(symbol);
  const [stock, spy, qqq, sic] = await Promise.all([dailyBars(ticker), dailyBars("SPY"), dailyBars("QQQ"), sicFor(ticker)]);
  const sector = sectorEtfForSic(sic);
  const sectorBars = sector && sector.symbol !== ticker ? await dailyBars(sector.symbol) : null;
  if (!stock || !spy) return { view: null, sector, message: "ไม่มีราคารายวันจริงของหุ้นหรือ SPY — เทียบไม่ได้" };
  const benchmarks = [{ symbol: "SPY", label: "S&P 500 (SPY)", bars: spy }];
  if (qqq) benchmarks.push({ symbol: "QQQ", label: "Nasdaq 100 (QQQ)", bars: qqq });
  if (sector && sectorBars) benchmarks.push({ symbol: sector.symbol, label: sector.label, bars: sectorBars });
  return { view: buildStrengthView(ticker, stock, benchmarks), sector, message: sector ? null : "ไม่รู้กลุ่มอุตสาหกรรมจากรหัส SIC ของ SEC — เทียบเฉพาะ SPY และ QQQ" };
}

export interface StrengthRankingResponse { rows: StrengthRankRow[]; spy: ReturnType<typeof horizonReturns> | null; skipped: string[]; truncated: boolean }

/** Ranks the provided Watchlist tickers by how much each beat SPY over 3 months. */
export async function loadStrengthRanking(watchlistTickers: string[] = []): Promise<StrengthRankingResponse> {
  const spy = await dailyBars("SPY");
  const all = [...new Set(watchlistTickers)];
  const tickers = all.slice(0, MAX_RANKED);
  if (!spy) return { rows: [], spy: null, skipped: tickers, truncated: all.length > tickers.length };
  const spyReturns = horizonReturns(spy);
  const rows: StrengthRankRow[] = [], skipped: string[] = [];
  for (let i = 0; i < tickers.length; i += 4) {
    const batch = await Promise.all(tickers.slice(i, i + 4).map(async (ticker) => ({ ticker, bars: await dailyBars(ticker) })));
    for (const { ticker, bars } of batch) {
      if (!bars) { skipped.push(ticker); continue; }
      const returns = horizonReturns(bars);
      const line = relativeLine(bars, spy);
      const now = line.at(-1)?.value, before = line.at(-22)?.value;
      const diff = (key: "1M" | "3M") => returns[key] !== undefined && spyReturns[key] !== undefined ? Number((returns[key]! - spyReturns[key]!).toFixed(2)) : null;
      rows.push({
        ticker,
        returns,
        vsSpy3M: diff("3M"),
        vsSpy1M: diff("1M"),
        held: false,
        rsTrend: now === undefined || before === undefined ? null : now > before * 1.02 ? "RISING" : now < before * 0.98 ? "FALLING" : "FLAT",
      });
    }
  }
  return { rows: rankStrength(rows), spy: spyReturns, skipped, truncated: all.length > tickers.length };
}
