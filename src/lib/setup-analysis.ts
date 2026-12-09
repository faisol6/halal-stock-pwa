import type { DataSourceMeta } from "../types/data-source.ts";
import type { Catalyst } from "../types/news.ts";
import type { OhlcvBar, Quote } from "../types/market.ts";
import type { AnalysisFactor, AnalysisMode, SetupAnalysis, SetupBlocker, SetupLabel } from "../types/analysis.ts";
import type { HalalAssessment } from "./halal.ts";
import type { TechnicalSnapshot } from "./indicators.ts";
import { buildRiskPlan } from "./risk-plan.ts";

export interface SetupAnalysisInput {
  symbol: string;
  mode: AnalysisMode;
  evaluatedAt: string;
  primaryBars: OhlcvBar[];
  contextBars?: { short: OhlcvBar[]; long: OhlcvBar[] };
  technical: TechnicalSnapshot;
  quote: Quote;
  catalysts: Catalyst[];
  halal: HalalAssessment;
  dataMeta: DataSourceMeta;
  priceMeta?: { quote: DataSourceMeta; primary: DataSourceMeta; short: DataSourceMeta; long: DataSourceMeta };
  portfolioUsd: number;
  riskPercent: number;
}

const factor = (
  key: string,
  label: string,
  score: number,
  maxScore: number,
  reason: string,
  evidence: string[],
): AnalysisFactor => ({
  key, label, score: Math.max(0, Math.min(maxScore, Math.round(score))), maxScore,
  direction: score >= maxScore * 0.7 ? "bullish" : score <= maxScore * 0.3 ? "bearish" : "neutral",
  reason, evidence,
});

const readyValue = (value: TechnicalSnapshot[keyof TechnicalSnapshot]) =>
  value.status === "ready" && "value" in value ? value.value : null;

function validBars(bars: OhlcvBar[]) {
  return bars.length > 0 && bars.every((bar, index) => {
    const values = [bar.open, bar.high, bar.low, bar.close, bar.volume];
    return Boolean(Date.parse(bar.date)) && values.every(Number.isFinite) && bar.volume >= 0 &&
      bar.high >= Math.max(bar.open, bar.close, bar.low) &&
      bar.low <= Math.min(bar.open, bar.close, bar.high) &&
      (index === 0 || Date.parse(bar.date) > Date.parse(bars[index - 1].date));
  });
}

export function labelForScore(score: number): SetupLabel {
  if (score >= 85) return "STRONG_SETUP";
  if (score >= 70) return "SETUP";
  if (score >= 55) return "WATCH";
  return "NO_SETUP";
}

export function scoreSetup(input: SetupAnalysisInput): SetupAnalysis {
  const { technical } = input;
  const ema9 = readyValue(technical.ema9);
  const ema20 = readyValue(technical.ema20);
  const ema50 = readyValue(technical.ema50);
  const vwap = readyValue(technical.vwap);
  const atr = readyValue(technical.atr);
  const support = readyValue(technical.support);
  const resistance = readyValue(technical.resistance);
  const rsi = readyValue(technical.rsi);
  const missingEvidence: string[] = [];

  const trendSignals = [ema9 !== null && ema20 !== null && ema9 > ema20, ema20 !== null && ema50 !== null && ema20 > ema50, vwap !== null && input.quote.price > vwap];
  const trendScore = trendSignals.filter(Boolean).length / trendSignals.length * 25;
  const macdBullish = technical.macd.status === "ready" && technical.macd.histogram > 0;
  const rsiConstructive = rsi !== null && rsi >= 50 && rsi <= 70;
  const momentumScore = (Number(macdBullish) + Number(rsiConstructive)) / 2 * 15;

  const recent = input.primaryBars.slice(-20);
  const priorVolumes = recent.slice(0, -1).map((bar) => bar.volume);
  const averageVolume = priorVolumes.length ? priorVolumes.reduce((sum, value) => sum + value, 0) / priorVolumes.length : 0;
  const relativeVolume = averageVolume > 0 ? recent.at(-1)!.volume / averageVolume : 0;
  const volumeScore = relativeVolume >= 2 ? 15 : relativeVolume >= 1.5 ? 12 : relativeVolume >= 1 ? 8 : 3;

  const riskPlan = buildRiskPlan({
    portfolioUsd: input.portfolioUsd, riskPercent: input.riskPercent, entry: input.quote.price,
    support, vwap, atr: atr ?? Number.NaN, resistance,
  });
  const structureScore = riskPlan.status === "ready" ? Math.min(15, riskPlan.availableRewardRisk >= 2 ? 15 : 12) : 0;

  const evaluatedMs=Date.parse(input.evaluatedAt);
  const catalystWindowMs=input.mode==="day"?3*86_400_000:14*86_400_000;
  const relevantCatalysts = input.catalysts.filter((item) => { const published=Date.parse(item.publishedAt);return item.tickers.includes(input.symbol)&&Number.isFinite(published)&&published<=evaluatedMs&&evaluatedMs-published<=catalystWindowMs; });
  const bestCatalyst = relevantCatalysts.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))[0];
  const catalystAgeFactor=!bestCatalyst?0:Math.max(0.35,1-(evaluatedMs-Date.parse(bestCatalyst.publishedAt))/catalystWindowMs);
  const catalystScore = !bestCatalyst ? 0 : (bestCatalyst.sentiment === "POSITIVE" ? (bestCatalyst.impact === "HIGH" ? 10 : 7) : bestCatalyst.sentiment === "NEGATIVE" ? 0 : 4)*catalystAgeFactor;
  const fundamentalsScore = input.halal.status === "PASS" ? 10 : 0;
  const direction = (bars:OhlcvBar[]) => bars.length>1 ? Math.sign(bars.at(-1)!.close-bars[0].close) : 0;
  const shortDirection=input.contextBars?.short?direction(input.contextBars.short):0;
  const longDirection=input.contextBars?.long?direction(input.contextBars.long):0;
  const timeframeAgreement=shortDirection>0&&longDirection>0;
  const baseDataQuality = input.dataMeta.status === "LIVE" ? 10 : input.dataMeta.status === "DELAYED" || input.dataMeta.status === "FRESH_CACHE" ? 8 : 0;
  const dataQualityScore = Math.max(0,baseDataQuality-(timeframeAgreement?0:2));

  if ([ema9, ema20, ema50, vwap, atr, support, resistance, rsi].some((value) => value === null)) {
    missingEvidence.push("ตัวชี้วัดทางเทคนิคบางรายการมีประวัติไม่เพียงพอ");
  }
  if (!bestCatalyst) missingEvidence.push("ไม่พบ catalyst ล่าสุดของหุ้น");
  if (!input.contextBars?.short.length || !input.contextBars?.long.length) missingEvidence.push("ข้อมูลยืนยันข้ามกรอบเวลาไม่ครบ");

  const factors = [
    factor("trend", "Trend", trendScore, 25, "EMA และราคากับ VWAP", [`EMA9 ${ema9}`, `EMA20 ${ema20}`, `EMA50 ${ema50}`]),
    factor("momentum", "Momentum", momentumScore, 15, "RSI และ MACD", [`RSI ${rsi}`, `MACD bullish ${macdBullish}`]),
    factor("volume", "Volume", volumeScore, 15, "ปริมาณเทียบค่าเฉลี่ย 20 แท่ง", [`Relative volume ${relativeVolume.toFixed(2)}x`]),
    factor("structure", "Structure", structureScore, 15, "แนวรับ แนวต้าน และ reward/risk", [riskPlan.status === "ready" ? `${riskPlan.availableRewardRisk}R` : riskPlan.reason]),
    factor("catalyst", "Catalyst", catalystScore, 10, "ทิศทางและผลกระทบข่าว", bestCatalyst ? [bestCatalyst.headline] : []),
    factor("fundamentals", "Fundamentals / Halal", fundamentalsScore, 10, "ผลคัดกรอง Halal", [input.halal.status]),
    factor("dataQuality", "Data quality / timeframe", dataQualityScore, 10, "แหล่งข้อมูล ความสด และ timeframe agreement", [input.dataMeta.status,`short ${shortDirection>0?"up":shortDirection<0?"down":"flat"}`,`long ${longDirection>0?"up":longDirection<0?"down":"flat"}`]),
  ];
  const rawScore = factors.reduce((sum, item) => sum + item.score, 0);
  const rawLabel = labelForScore(rawScore);
  const blockers: SetupBlocker[] = [];
  const addBlocker = (code: SetupBlocker["code"], message: string) => {
    if (!blockers.some((item) => item.code === code)) blockers.push({ code, message });
  };

  const quoteAge=evaluatedMs-Date.parse(input.quote.asOf);const barAge=evaluatedMs-Date.parse(input.primaryBars.at(-1)?.date??"");
  if (input.mode === "day" && (!Number.isFinite(quoteAge)||!Number.isFinite(barAge)||quoteAge>300_000||barAge>300_000||quoteAge<0||barAge<0)) addBlocker("STALE_DATA", "ราคา quote หรือแท่ง 5 นาทีเก่ากว่า 5 นาที");
  if (!input.dataMeta.marketTime || !Date.parse(input.dataMeta.marketTime) || !Date.parse(input.quote.asOf) || !validBars(input.primaryBars)) {
    addBlocker("INVALID_DATA", "เวลาอ้างอิงหรือแท่งราคาไม่สมบูรณ์");
  }
  const priceStatuses=input.priceMeta?[input.priceMeta.quote.status,input.priceMeta.primary.status,input.priceMeta.short.status,input.priceMeta.long.status]:[input.dataMeta.status];
  if (priceStatuses.includes("STALE_CACHE")) addBlocker("STALE_DATA", "ราคาหรือกรอบเวลายืนยันมาจาก stale cache หลังรีเฟรชไม่สำเร็จ");
  if (priceStatuses.includes("MOCK_FALLBACK")) addBlocker("MOCK_DATA", "ข้อมูลราคาหรือกราฟเป็น mock ใช้เพื่อสาธิตเท่านั้น");
  if (input.halal.status === "FAIL") addBlocker("HALAL_FAIL", "หุ้นไม่ผ่านตัวกรอง Halal");
  if (input.halal.status === "REVIEW_REQUIRED") addBlocker("HALAL_REVIEW", "ข้อมูล Halal ต้องตรวจสอบเพิ่มเติม");
  if (riskPlan.status === "blocked") {
    addBlocker(riskPlan.reason.includes("1.5") ? "LOW_REWARD_RISK" : "INVALID_RISK", riskPlan.reason);
  }

  return {
    symbol: input.symbol, mode: input.mode, evaluatedAt: input.evaluatedAt,
    rawScore, rawLabel, finalLabel: blockers.length ? "NO_SETUP" : rawLabel,
    factors, missingEvidence, blockers, riskPlan,
    strategy: { version: "hybrid-v1", validationStatus: "UNVALIDATED", sampleSize: 0 },
  };
}
