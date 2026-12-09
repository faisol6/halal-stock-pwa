import { buildPriceZones } from "../lib/price-zones.ts";
import { aggregateCompletedWeeks, analyzeStage, relativeStrength, type StageResult } from "../lib/stage-analysis.ts";
import { assessNewsRisk, type NewsRiskSummary } from "../lib/news-risk.ts";
import { assessZones, type HalalCheck, type RelativeStrengthSummary, type ZoneAssessment } from "../lib/zone-assessment.ts";
import { buildEarningsOutlook, type EarningsOutlook } from "../lib/earnings-calendar.ts";
import { resolveHalal } from "../lib/halal-resolution.ts";
import { fedService } from "./fed-service.ts";
import type { FedLevel } from "../lib/fed.ts";
import type { DividendEvent, HalalReview } from "../types/portfolio.ts";
import { liveTerminalService } from "./terminal-service.ts";
import { validateTicker } from "./config.ts";
import type { DataEnvelope, DataSourceMeta } from "../types/data-source.ts";
import type { PriceZones } from "../lib/price-zones.ts";
import type { SplitEvent } from "../types/market.ts";

export interface PriceZonesResponse {
  symbol: string;
  mode: "day" | "swing";
  zones: PriceZones;
  meta: DataSourceMeta;
  referenceSource: string;
  market: { symbol: string; changePercent: number | null; asOf: string | null; status: string }[];
  stage: StageResult;
  marketStage: StageResult | null;
  relative: RelativeStrengthSummary | null;
  news: NewsRiskSummary;
  splits: SplitEvent[] | null;
  halalReady: boolean;
  halal: HalalCheck;
  earnings: EarningsOutlook;
  assessment: ZoneAssessment | null;
  industry: string | null;
  dividends: DividendEvent[] | null;
  companyName: string | null;
  price: number | null;
  fed: { level: FedLevel; message: string; nextEnd: string | null } | null;
  evaluatedAt: string;
}

const real = (meta: DataSourceMeta) => ["LIVE", "DELAYED", "FRESH_CACHE", "STALE_CACHE"].includes(meta.status);
const fresh = (meta: DataSourceMeta) => ["LIVE", "DELAYED", "FRESH_CACHE"].includes(meta.status);
async function settle<T>(task: Promise<DataEnvelope<T>>): Promise<DataEnvelope<T> | null> {
  try { return await task; } catch { return null; }
}

export async function loadPriceZones(
  symbol: string,
  mode: "day" | "swing",
  manualReview: HalalReview | null = null,
): Promise<PriceZonesResponse> {
  const ticker = validateTicker(symbol);
  const [history, quote, spyQuote, qqqQuote, daily, spyDaily, news, splits, halal, earningsReports, dividends, fedResult] = await Promise.all([
    liveTerminalService.getHistory(ticker, mode === "day" ? "5m" : "1d", mode === "day" ? "5d" : "1y"),
    liveTerminalService.getQuote(ticker),
    liveTerminalService.getQuote("SPY"),
    liveTerminalService.getQuote("QQQ"),
    settle(liveTerminalService.getHistory(ticker, "1d", "2y")),
    settle(liveTerminalService.getHistory("SPY", "1d", "2y")),
    settle(liveTerminalService.listCatalysts(ticker)),
    settle(liveTerminalService.getSplits(ticker)),
    settle(liveTerminalService.getFundamentals(ticker)),
    settle(liveTerminalService.getEarningsReports(ticker)),
    settle(liveTerminalService.getDividends(ticker)),
    fedService.getFedOutlook().catch(() => null),
  ]);

  const now = new Date(Date.now());
  const recent = (asOf: string, maxAge: number) => {
    const age = now.getTime() - Date.parse(asOf);
    return Number.isFinite(age) && age >= 0 && age <= maxAge;
  };
  const quoted = quote.data && fresh(quote.meta) && recent(quote.data.asOf, 5 * 86_400_000) && Number.isFinite(quote.data.price) && quote.data.price > 0;
  const price = quoted ? quote.data!.price : history.data?.at(-1)?.close ?? 0;
  const lastBar = history.data?.at(-1)?.date;
  const historyAge = lastBar ? now.getTime() - Date.parse(lastBar) : NaN;
  const validHistoryTime = Number.isFinite(historyAge) && historyAge >= 0;
  const staleHistory = validHistoryTime && historyAge > (mode === "day" ? 5 * 60_000 : 5 * 86_400_000);
  const meta = staleHistory && real(history.meta)
    ? { ...history.meta, status: "STALE_CACHE" as const, errorReason: history.meta.errorReason ?? "แท่งราคาล่าสุดเก่าเกินช่วงที่ใช้วางแผน — แสดงโครงสร้างย้อนหลังเท่านั้น" }
    : history.meta;
  const zones: PriceZones = real(history.meta) && history.data && validHistoryTime
    ? buildPriceZones(history.data, price)
    : { status: "insufficient", reason: "ยังไม่มีแท่งราคาจริงที่มีเวลาอ้างอิงถูกต้องสำหรับคำนวณโซน" };

  const usableDaily = (envelope: typeof daily) => (envelope?.data && real(envelope.meta) ? envelope.data : null);
  const stockBars = usableDaily(daily), spyBars = usableDaily(spyDaily);
  const stage: StageResult = stockBars ? analyzeStage(stockBars, now) : { status: "insufficient", reason: "ไม่มีกราฟรายวันจริงย้อนหลัง 2 ปี", weeks: 0 };
  const marketStage = spyBars ? analyzeStage(spyBars, now) : null;
  const relative = stockBars && spyBars ? relativeStrength(aggregateCompletedWeeks(stockBars, now), aggregateCompletedWeeks(spyBars, now), 13) : null;

  const newsUsable = Boolean(news?.data && fresh(news.meta) && !/mock/i.test(news.meta.provider));
  const newsRisk = assessNewsRisk({ items: news?.data ?? null, usable: newsUsable, ticker, companyName: quote.data?.name ?? null, now });
  const splitList = splits?.data && real(splits.meta) ? splits.data : null;
  const halalCheck: HalalCheck = resolveHalal({ ticker, sec: halal?.data ?? null, secMeta: halal?.meta ?? null, review: manualReview, now });
  const halalReady = halalCheck.ready;
  const activity = halal?.data?.ticker === ticker ? halal.data.criteria.find((item) => item.key === "businessActivity") : undefined;
  const industry = typeof activity?.value === "string" && activity.value.trim() ? activity.value.split(";")[0].trim() : null;
  const dividendList = dividends?.data && real(dividends.meta) ? dividends.data : null;
  const reports = earningsReports?.data && real(earningsReports.meta) && earningsReports.data.ticker === ticker ? earningsReports.data.reports : null;
  const earnings = buildEarningsOutlook({ reports, scheduled: [], now });
  const dataFresh = fresh(meta) && !staleHistory && Boolean(daily && fresh(daily.meta));
  const fedOutlook = fedResult?.outlook ?? null;
  const fed = fedOutlook ? { level: fedOutlook.level, message: fedOutlook.message, nextEnd: fedOutlook.next?.end ?? null } : null;
  const assessment = assessZones({ mode, zones, bars: history.data ?? [], stage, marketStage, relative, news: newsRisk, halal: halalCheck, earnings, fed, dataFresh, splits: splitList, now });

  return {
    symbol: ticker,
    mode,
    zones,
    meta,
    referenceSource: quoted ? `ราคาอ้างอิง ณ ${new Date(quote.data!.asOf).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })} (เวลาไทย)` : "ราคาปิดแท่งสุดท้ายในกราฟ",
    market: [spyQuote, qqqQuote].map((item, index) => ({
      symbol: index === 0 ? "SPY" : "QQQ",
      changePercent: fresh(item.meta) && item.data && recent(item.data.asOf, 24 * 3_600_000) && Number.isFinite(item.data.changePercent) ? item.data.changePercent : null,
      asOf: item.data?.asOf ?? null,
      status: item.meta.status,
    })),
    stage,
    marketStage,
    relative,
    news: newsRisk,
    splits: splitList,
    halalReady,
    halal: halalCheck,
    earnings,
    assessment,
    industry,
    dividends: dividendList,
    companyName: quote.data?.name ?? null,
    fed,
    price: Number.isFinite(price) && price > 0 ? price : null,
    evaluatedAt: now.toISOString(),
  };
}
