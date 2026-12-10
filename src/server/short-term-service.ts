import { resolveHalal, type HalalCheck } from "../lib/halal-resolution.ts";
import {
  analyzeTenPctPotential,
  assessShortTermGuardrails,
  computeIntradayLevels,
  computeShortTermMetrics,
  evaluateMarketPulse,
  evaluateShortTermCandidate,
  type IntradayLevels,
  type MarketPulseSummary,
  type PulseItem,
  type ShortTermGuardrails,
  type ShortTermMetrics,
  type ShortTermScanRow,
  type TenPctFeasibility,
} from "../lib/short-term.ts";
import type { ExtendedHoursQuote } from "../types/market.ts";
import type { HalalReview } from "../types/portfolio.ts";
import { validateTicker } from "./config.ts";
import { loadPriceZones } from "./price-zones-service.ts";
import { loadStageScanUniverse, type ScanHalal } from "./stage-scan-service.ts";
import { liveTerminalService } from "./terminal-service.ts";

const REAL = new Set(["LIVE", "DELAYED", "FRESH_CACHE", "STALE_CACHE"]);

const PULSE_TARGETS: Array<{ symbol: string; label: string; group: "INDEX" | "SECTOR" }> = [
  { symbol: "SPY", label: "S&P 500", group: "INDEX" },
  { symbol: "QQQ", label: "Nasdaq 100", group: "INDEX" },
  { symbol: "IWM", label: "หุ้นเล็ก (Russell)", group: "INDEX" },
  { symbol: "SMH", label: "เซมิคอนดักเตอร์", group: "SECTOR" },
  { symbol: "XLK", label: "เทคโนโลยี", group: "SECTOR" },
  { symbol: "XLE", label: "พลังงาน", group: "SECTOR" },
  { symbol: "XLV", label: "สุขภาพ / ยา", group: "SECTOR" },
  { symbol: "XLI", label: "อุตสาหกรรม", group: "SECTOR" },
  { symbol: "XLY", label: "สินค้าฟุ่มเฟือย", group: "SECTOR" },
  { symbol: "XLC", label: "สื่อสาร", group: "SECTOR" },
  { symbol: "XLP", label: "สินค้าจำเป็น", group: "SECTOR" },
  { symbol: "XLU", label: "สาธารณูปโภค", group: "SECTOR" },
  { symbol: "XLB", label: "วัตถุดิบ", group: "SECTOR" },
];

function ema20Last(closes: number[]): number | null {
  if (closes.length < 20) return null;
  const k = 2 / 21;
  let val = closes[0]!;
  for (let i = 1; i < closes.length; i++) val = closes[i]! * k + val * (1 - k);
  return val;
}

export async function loadMarketPulse(now = new Date()): Promise<MarketPulseSummary> {
  const results = new Array<PulseItem>(PULSE_TARGETS.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (cursor < PULSE_TARGETS.length) {
        const idx = cursor++;
        const target = PULSE_TARGETS[idx]!;
        try {
          const [quote, hist] = await Promise.all([
            liveTerminalService.getQuote(target.symbol),
            target.group === "INDEX"
              ? liveTerminalService.getHistory(target.symbol, "1d", "3mo").catch(() => null)
              : Promise.resolve(null),
          ]);
          const q = quote.data && REAL.has(quote.meta.status) ? quote.data : null;
          let aboveEma20: boolean | null = null;
          if (hist?.data && REAL.has(hist.meta.status) && hist.data.length >= 20) {
            const ema = ema20Last(hist.data.map((b) => b.close));
            const px = q?.price ?? hist.data.at(-1)!.close;
            if (ema !== null) aboveEma20 = px >= ema;
          }
          results[idx] = {
            symbol: target.symbol,
            label: target.label,
            group: target.group,
            price: q?.price ?? null,
            changePercent: q?.changePercent ?? null,
            aboveEma20,
          };
        } catch {
          results[idx] = { symbol: target.symbol, label: target.label, group: target.group, price: null, changePercent: null, aboveEma20: null };
        }
      }
    }),
  );
  return evaluateMarketPulse(results, now);
}

export type ShortTermScanEntry = ShortTermScanRow & { halal: ScanHalal | null };

async function scanOneShortTerm(ticker: string, review: HalalReview | null, now: Date): Promise<ShortTermScanEntry> {
  try {
    const hist = await liveTerminalService.getHistory(ticker, "1d", "3mo");
    const bars = hist.data && REAL.has(hist.meta.status) ? hist.data : [];
    const row = evaluateShortTermCandidate(ticker, bars, now);
    if (row.status !== "CANDIDATE") return { ...row, halal: null };
    const sec = await liveTerminalService.getFundamentals(ticker).catch(() => null);
    const check = resolveHalal({ ticker, sec: sec?.data ?? null, secMeta: sec?.meta ?? null, review, now });
    const halal: ScanHalal = check.ready ? "PASS" : check.status === "FAIL" ? "FAIL" : check.status === "REVIEW_REQUIRED" ? "REVIEW_REQUIRED" : "UNKNOWN";
    return { ...row, halal };
  } catch {
    return {
      ticker, status: "INSUFFICIENT", setupKind: null, score: 0, price: null, todayChangePct: null, adrPct: null,
      rvol: null, distToHigh20Pct: null, dollarVolume20d: null, extended: false, reasons: [], note: "ดึงราคาไม่สำเร็จ",
      checkedAt: now.toISOString(), halal: null,
    };
  }
}

export async function evaluateShortTermBatch(
  tickersInput: string[],
  reviews: Record<string, HalalReview | undefined> = {},
  now = new Date(),
): Promise<ShortTermScanEntry[]> {
  const batch = [...new Set(tickersInput)].slice(0, 8);
  const out = new Array<ShortTermScanEntry>(batch.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, batch.length) }, async () => {
      while (cursor < batch.length) {
        const idx = cursor++;
        const ticker = batch[idx]!;
        out[idx] = await scanOneShortTerm(ticker, reviews[ticker] ?? null, now);
      }
    }),
  );
  return out;
}

export interface ShortTermSetupResponse {
  ticker: string;
  companyName: string | null;
  price: number | null;
  extendedHours: ExtendedHoursQuote | null;
  metrics: ShortTermMetrics | null;
  tenPctFeasibility: TenPctFeasibility;
  intraday: IntradayLevels;
  guardrails: ShortTermGuardrails;
  halalStatus: "PASS" | "FAIL" | "REVIEW_REQUIRED" | null;
  halalReady: boolean;
  halal: HalalCheck | null;
  earningsDaysUntil: number | null;
  earningsDate: string | null;
  fedLevel: string | null;
  nearestResistance: number | null;
  suggestedEntry: number | null;
  suggestedStop: number | null;
  evaluatedAt: string;
}

export async function loadShortTermSetup(
  symbol: string,
  manualReview: HalalReview | null = null,
  now = new Date(),
): Promise<ShortTermSetupResponse> {
  const ticker = validateTicker(symbol);
  const [quoteEnv, dailyEnv, intradayEnv, levels, spyQuote, qqqQuote, spyHist, qqqHist] = await Promise.all([
    liveTerminalService.getQuote(ticker).catch(() => null),
    liveTerminalService.getHistory(ticker, "1d", "6mo").catch(() => null),
    liveTerminalService.getHistory(ticker, "5m", "5d").catch(() => null),
    loadPriceZones(ticker, "swing", manualReview).catch(() => null),
    liveTerminalService.getQuote("SPY").catch(() => null),
    liveTerminalService.getQuote("QQQ").catch(() => null),
    liveTerminalService.getHistory("SPY", "1d", "3mo").catch(() => null),
    liveTerminalService.getHistory("QQQ", "1d", "3mo").catch(() => null),
  ]);

  const dailyBars = dailyEnv?.data && REAL.has(dailyEnv.meta.status) ? dailyEnv.data : [];
  const intradayBars = intradayEnv?.data && REAL.has(intradayEnv.meta.status) ? intradayEnv.data : [];
  const metrics = computeShortTermMetrics(dailyBars);
  const price = levels?.price ?? quoteEnv?.data?.price ?? metrics?.price ?? null;
  const extendedHours = quoteEnv?.data && REAL.has(quoteEnv.meta.status) ? (quoteEnv.data.extendedHours ?? null) : null;
  const intraday = computeIntradayLevels(intradayBars, dailyBars, price);

  const pulseItems: PulseItem[] = [
    {
      symbol: "SPY", label: "S&P 500", group: "INDEX",
      price: spyQuote?.data?.price ?? null, changePercent: spyQuote?.data?.changePercent ?? null,
      aboveEma20: spyHist?.data && spyHist.data.length >= 20 ? (spyQuote?.data?.price ?? spyHist.data.at(-1)!.close) >= (ema20Last(spyHist.data.map((b) => b.close)) ?? 0) : null,
    },
    {
      symbol: "QQQ", label: "Nasdaq 100", group: "INDEX",
      price: qqqQuote?.data?.price ?? null, changePercent: qqqQuote?.data?.changePercent ?? null,
      aboveEma20: qqqHist?.data && qqqHist.data.length >= 20 ? (qqqQuote?.data?.price ?? qqqHist.data.at(-1)!.close) >= (ema20Last(qqqHist.data.map((b) => b.close)) ?? 0) : null,
    },
  ];
  const marketRegime = evaluateMarketPulse(pulseItems, now).regime;

  const guardrails = assessShortTermGuardrails({
    metrics,
    halalReady: levels?.halalReady ?? false,
    halalStatus: levels?.halal.status ?? null,
    earningsDaysUntil: levels?.earnings.daysUntil ?? null,
    earningsLevel: levels?.earnings.level ?? null,
    fedLevel: levels?.fed?.level ?? null,
    newsStatus: levels?.news.status ?? null,
    marketRegime,
  });

  const nearestResistance = levels?.zones.status === "ready"
    ? (levels.zones.resistances.find((r) => price !== null && r.low > price)?.low ?? null)
    : null;

  // Suggest a disciplined tight stop: max of (day low, ORB low, EMA10, entry - 0.75×ATR) below entry.
  let suggestedEntry: number | null = price ? Number(price.toFixed(2)) : null;
  let suggestedStop: number | null = null;
  if (suggestedEntry !== null && metrics) {
    const candidates = [intraday.dayLow, intraday.orb15Low, metrics.ema10, suggestedEntry - metrics.atr14 * 0.75]
      .filter((v): v is number => v !== null && v > 0 && v < suggestedEntry! * 0.992 && v > suggestedEntry! * 0.88);
    if (candidates.length) {
      suggestedStop = Number(Math.max(...candidates).toFixed(2));
    } else {
      suggestedStop = Number(Math.max(0.01, suggestedEntry - Math.max(metrics.atr14 * 0.75, suggestedEntry * 0.03)).toFixed(2));
    }
  } else {
    suggestedEntry = null;
  }

  const tenPctFeasibility = analyzeTenPctPotential({
    dailyBars,
    metrics,
    entryPrice: suggestedEntry ?? price,
    stopPrice: suggestedStop,
    nearestResistance,
    targetPct: 10,
  });

  return {
    ticker,
    companyName: levels?.companyName ?? null,
    price,
    extendedHours,
    metrics,
    tenPctFeasibility,
    intraday,
    guardrails,
    halalStatus: levels?.halal.status ?? null,
    halalReady: levels?.halalReady ?? false,
    halal: levels?.halal ?? null,
    earningsDaysUntil: levels?.earnings.daysUntil ?? null,
    earningsDate: levels?.earnings.nextDate ?? null,
    fedLevel: levels?.fed?.level ?? null,
    nearestResistance,
    suggestedEntry,
    suggestedStop,
    evaluatedAt: now.toISOString(),
  };
}

export { loadStageScanUniverse as loadShortTermUniverse };
