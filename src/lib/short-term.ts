import type { OhlcvBar } from "../types/market.ts";
import type { FedLevel } from "./fed.ts";
import type { NewsRiskStatus } from "./news-risk.ts";

/**
 * Isolated Short-Term / Short-Swing (1–5 day) engine with strict mistake-prevention guardrails.
 * Separate from the core Stage 2 pullback system. Delayed free quotes are for planning, not scalping.
 */
export const SHORT_TERM_RULES = {
  minPrice: 5,
  minDollarVolume20d: 10_000_000,
  minAdrPct: 3.5,
  highRvolThreshold: 1.5,
  nearBreakoutPct: 4,
  maxEma10ExtensionAtr: 2.2,
  maxIntradayAdrUsedPct: 120,
  maxAllocationPct: 15,
  riskChoices: [0.5, 1, 1.5] as const,
} as const;

export type ShortTermSetupKind = "BREAKOUT" | "NEAR_BREAKOUT" | "MOMENTUM_PULLBACK" | "WATCH";
export type ShortTermScanStatus = "CANDIDATE" | "EXTENDED" | "WEAK" | "ILLIQUID" | "INSUFFICIENT";
export type MarketRegime = "FAVORABLE" | "MIXED" | "DEFENSIVE";
export type GuardrailVerdict = "READY_TO_PLAN" | "CAUTION" | "BLOCKED";

export interface ShortTermMetrics {
  price: number;
  todayChangePct: number;
  adrPct: number;
  atr14: number;
  rvol: number | null;
  dollarVolume20d: number;
  high20: number;
  distToHigh20Pct: number;
  ema10: number;
  ema20: number;
  aboveEma10: boolean;
  aboveEma20: boolean;
  ema10ExtensionAtr: number;
  todayRangePctOfAdr: number | null;
  extended: boolean;
  extendedReasons: string[];
}

export interface IntradayLevels {
  sessionDate: string | null;
  pdh: number | null;
  pdl: number | null;
  orb15High: number | null;
  orb15Low: number | null;
  vwap: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  priceVsVwap: "ABOVE" | "BELOW" | null;
  priceVsOrb: "ABOVE_ORB" | "INSIDE_ORB" | "BELOW_ORB" | null;
}

export interface ShortTermScanRow {
  ticker: string;
  status: ShortTermScanStatus;
  setupKind: ShortTermSetupKind | null;
  score: number;
  price: number | null;
  todayChangePct: number | null;
  adrPct: number | null;
  rvol: number | null;
  distToHigh20Pct: number | null;
  dollarVolume20d: number | null;
  extended: boolean;
  reasons: string[];
  note: string;
  checkedAt: string;
}

export interface PulseItem {
  symbol: string;
  label: string;
  group: "INDEX" | "SECTOR";
  price: number | null;
  changePercent: number | null;
  aboveEma20: boolean | null;
}

export interface MarketPulseSummary {
  regime: MarketRegime;
  headline: string;
  advice: string;
  indices: PulseItem[];
  sectors: PulseItem[];
  updatedAt: string;
}

export interface ShortTermGuardrails {
  verdict: GuardrailVerdict;
  blockers: string[];
  cautions: string[];
  passed: string[];
}

export interface PartialTpPlan {
  status: "ready" | "blocked";
  reason?: string;
  entry: number;
  stop: number;
  stopDistancePct: number;
  stopInAdr: number | null;
  shares: number;
  riskPerShare: number;
  positionUsd: number;
  positionThb: number;
  positionPct: number;
  lossAtStopUsd: number;
  lossAtStopThb: number;
  gapPrice: number;
  gapLossUsd: number;
  gapLossThb: number;
  limitedBy: "RISK" | "ALLOCATION";
  tp1: { r: number; price: number; gainPct: number; sellShares: number; profitUsd: number; profitThb: number; action: string };
  tp2: { r: number; price: number; gainPct: number; sellShares: number; profitUsd: number; profitThb: number; action: string };
  blendedProfitUsd: number;
  blendedProfitThb: number;
  blendedR: number;
  warnings: string[];
}

const round = (v: number, d = 2) => Number(v.toFixed(d));
const nyDayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const nyHourMinFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false });

function emaSeries(values: number[], period: number): number[] {
  if (!values.length) return [];
  const k = 2 / (period + 1);
  const out = [values[0]!];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i]! * k + out[i - 1]! * (1 - k));
  }
  return out;
}

function wilderAtr(bars: OhlcvBar[], period = 14): number {
  if (bars.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const cur = bars[i]!, prev = bars[i - 1]!;
    trs.push(Math.max(cur.high - cur.low, Math.abs(cur.high - prev.close), Math.abs(cur.low - prev.close)));
  }
  const slice = trs.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

/** Average Daily Range % over the last N daily bars — measures whether a stock moves fast enough for short-swing trading. */
export function computeAdrPct(bars: OhlcvBar[], period = 14): number | null {
  if (bars.length < period) return null;
  const slice = bars.slice(-period);
  let sum = 0;
  for (const b of slice) {
    if (!(b.low > 0) || !(b.high >= b.low)) return null;
    sum += ((b.high - b.low) / b.low) * 100;
  }
  return round(sum / slice.length, 2);
}

/** Relative Volume: latest bar volume divided by the 20-bar average prior to it. */
export function computeRvol(bars: OhlcvBar[], period = 20): number | null {
  if (bars.length < period + 1) return null;
  const latest = bars.at(-1)!;
  const prior = bars.slice(-(period + 1), -1);
  const avg = prior.reduce((sum, b) => sum + b.volume, 0) / prior.length;
  if (!(avg > 0)) return null;
  return round(latest.volume / avg, 2);
}

export function computeShortTermMetrics(dailyBars: OhlcvBar[]): ShortTermMetrics | null {
  if (dailyBars.length < 25) return null;
  const last = dailyBars.at(-1)!;
  const prev = dailyBars.at(-2)!;
  if (!(last.close > 0) || !(prev.close > 0)) return null;

  const adrPct = computeAdrPct(dailyBars, 14);
  if (adrPct === null) return null;
  const atr14 = wilderAtr(dailyBars, 14);
  const rvol = computeRvol(dailyBars, 20);
  const recent20 = dailyBars.slice(-20);
  const dollarVolume20d = recent20.reduce((sum, b) => sum + b.close * b.volume, 0) / recent20.length;
  const prior20 = dailyBars.slice(-21, -1);
  const high20 = Math.max(...prior20.map((b) => b.high));
  const distToHigh20Pct = round(((last.close - high20) / high20) * 100, 2);

  const closes = dailyBars.map((b) => b.close);
  const ema10 = emaSeries(closes, 10).at(-1)!;
  const ema20 = emaSeries(closes, 20).at(-1)!;
  const todayChangePct = round(((last.close - prev.close) / prev.close) * 100, 2);
  const ema10ExtensionAtr = atr14 > 0 ? round((last.close - ema10) / atr14, 2) : 0;
  const todayRangePct = last.low > 0 ? ((last.high - last.low) / last.low) * 100 : 0;
  const todayRangePctOfAdr = adrPct > 0 ? round((todayRangePct / adrPct) * 100, 0) : null;

  const extendedReasons: string[] = [];
  if (ema10ExtensionAtr > SHORT_TERM_RULES.maxEma10ExtensionAtr) {
    extendedReasons.push(`ราคาห่าง EMA10 ถึง +${ema10ExtensionAtr}× ATR (เกินเกณฑ์ ${SHORT_TERM_RULES.maxEma10ExtensionAtr}×) — เสี่ยงซื้อยอด`);
  }
  if (todayChangePct > adrPct * 1.5 && todayChangePct >= 5) {
    extendedReasons.push(`วันนี้พุ่งแล้ว +${todayChangePct}% (เกิน 1.5 เท่าของ ADR ${adrPct}%) — ระวังแรงขายทำกำไร`);
  }
  if (todayRangePctOfAdr !== null && todayRangePctOfAdr > SHORT_TERM_RULES.maxIntradayAdrUsedPct && todayChangePct > 0) {
    extendedReasons.push(`วันนี้วิ่งใช้ระยะไปแล้ว ${todayRangePctOfAdr}% ของ ADR เฉลี่ย — เหลือพื้นที่วิ่งจำกัด`);
  }

  return {
    price: round(last.close, 4),
    todayChangePct,
    adrPct,
    atr14: round(atr14, 4),
    rvol,
    dollarVolume20d: round(dollarVolume20d, 0),
    high20: round(high20, 4),
    distToHigh20Pct,
    ema10: round(ema10, 4),
    ema20: round(ema20, 4),
    aboveEma10: last.close >= ema10,
    aboveEma20: last.close >= ema20,
    ema10ExtensionAtr,
    todayRangePctOfAdr,
    extended: extendedReasons.length > 0,
    extendedReasons,
  };
}

/** Computes PDH/PDL, Opening Range (first 15m of latest NY session), and session VWAP from 5m + daily bars. */
export function computeIntradayLevels(intradayBars: OhlcvBar[], dailyBars: OhlcvBar[], referencePrice: number | null): IntradayLevels {
  const empty: IntradayLevels = { sessionDate: null, pdh: null, pdl: null, orb15High: null, orb15Low: null, vwap: null, dayHigh: null, dayLow: null, priceVsVwap: null, priceVsOrb: null };
  let sessionDate: string | null = null;
  let sessionBars: OhlcvBar[] = [];

  if (intradayBars.length) {
    const withDay = intradayBars.map((bar) => {
      const d = new Date(bar.date);
      return { bar, day: nyDayFormatter.format(d), hm: nyHourMinFormatter.format(d) };
    });
    sessionDate = withDay.at(-1)!.day;
    sessionBars = withDay
      .filter((item) => item.day === sessionDate && item.hm >= "09:30" && item.hm <= "16:00")
      .map((item) => item.bar);
    if (!sessionBars.length) {
      sessionBars = withDay.filter((item) => item.day === sessionDate).map((item) => item.bar);
    }
  }

  // Previous day's high/low from daily bars (strictly before sessionDate if known, else second-to-last daily bar).
  let prevDaily: OhlcvBar | null = null;
  if (dailyBars.length >= 2) {
    if (sessionDate) {
      const prior = dailyBars.filter((b) => nyDayFormatter.format(new Date(b.date)) < sessionDate!);
      prevDaily = prior.at(-1) ?? dailyBars.at(-2) ?? null;
    } else {
      prevDaily = dailyBars.at(-2) ?? null;
    }
  }

  if (!sessionBars.length) {
    return { ...empty, pdh: prevDaily ? round(prevDaily.high, 4) : null, pdl: prevDaily ? round(prevDaily.low, 4) : null };
  }

  // First 3 bars of 5-minute data = 15-minute Opening Range (09:30–09:45 NY).
  const orbBars = sessionBars.slice(0, 3);
  const orb15High = orbBars.length >= 2 ? round(Math.max(...orbBars.map((b) => b.high)), 4) : null;
  const orb15Low = orbBars.length >= 2 ? round(Math.min(...orbBars.map((b) => b.low)), 4) : null;
  const dayHigh = round(Math.max(...sessionBars.map((b) => b.high)), 4);
  const dayLow = round(Math.min(...sessionBars.map((b) => b.low)), 4);

  let pvSum = 0;
  let volSum = 0;
  for (const b of sessionBars) {
    const typical = (b.high + b.low + b.close) / 3;
    pvSum += typical * b.volume;
    volSum += b.volume;
  }
  const vwap = volSum > 0 ? round(pvSum / volSum, 4) : null;
  const px = referencePrice ?? sessionBars.at(-1)!.close;
  const priceVsVwap = vwap !== null ? (px >= vwap ? "ABOVE" : "BELOW") : null;
  const priceVsOrb = orb15High !== null && orb15Low !== null
    ? (px > orb15High ? "ABOVE_ORB" : px < orb15Low ? "BELOW_ORB" : "INSIDE_ORB")
    : null;

  return {
    sessionDate,
    pdh: prevDaily ? round(prevDaily.high, 4) : null,
    pdl: prevDaily ? round(prevDaily.low, 4) : null,
    orb15High,
    orb15Low,
    vwap,
    dayHigh,
    dayLow,
    priceVsVwap,
    priceVsOrb,
  };
}

/** Evaluates one stock for the Short-Swing Scanner (strict liquidity + ADR% + RVOL/Breakout + anti-chase). */
export function evaluateShortTermCandidate(ticker: string, dailyBars: OhlcvBar[], now = new Date()): ShortTermScanRow {
  const checkedAt = now.toISOString();
  const base = { ticker, setupKind: null, score: 0, price: null, todayChangePct: null, adrPct: null, rvol: null, distToHigh20Pct: null, dollarVolume20d: null, extended: false, reasons: [] as string[], checkedAt };
  const m = computeShortTermMetrics(dailyBars);
  if (!m) return { ...base, status: "INSUFFICIENT", note: "กราฟรายวันย้อนหลังไม่พอ" };

  const filled = { ...base, price: m.price, todayChangePct: m.todayChangePct, adrPct: m.adrPct, rvol: m.rvol, distToHigh20Pct: m.distToHigh20Pct, dollarVolume20d: m.dollarVolume20d, extended: m.extended };
  if (m.price < SHORT_TERM_RULES.minPrice || m.dollarVolume20d < SHORT_TERM_RULES.minDollarVolume20d) {
    return { ...filled, status: "ILLIQUID", note: `ราคาต่ำกว่า $${SHORT_TERM_RULES.minPrice} หรือมูลค่าซื้อขายต่ำกว่า $10M/วัน — ข้ามเพื่อเลี่ยง spread กว้าง` };
  }
  if (m.adrPct < SHORT_TERM_RULES.minAdrPct || !m.aboveEma20) {
    return { ...filled, status: "WEAK", note: m.adrPct < SHORT_TERM_RULES.minAdrPct ? `ADR ${m.adrPct}% ต่ำกว่า ${SHORT_TERM_RULES.minAdrPct}% (วิ่งช้าเกินสำหรับเล่นสั้น)` : "ราคาอยู่ใต้ EMA20" };
  }

  let setupKind: ShortTermSetupKind = "WATCH";
  const reasons: string[] = [];
  let score = 0;

  if (m.distToHigh20Pct >= 0) {
    setupKind = "BREAKOUT";
    score += 35;
    reasons.push(`ทะลุ High 20 วัน (+${m.distToHigh20Pct}%)`);
  } else if (m.distToHigh20Pct >= -SHORT_TERM_RULES.nearBreakoutPct) {
    setupKind = "NEAR_BREAKOUT";
    score += 30;
    reasons.push(`จ่อทะลุ High 20 วัน (${m.distToHigh20Pct}%)`);
  } else if (m.aboveEma10 && m.ema10ExtensionAtr <= 1.2) {
    setupKind = "MOMENTUM_PULLBACK";
    score += 22;
    reasons.push("พักตัวเหนือ EMA10/EMA20 ไม่ห่างเส้น");
  }

  if (m.adrPct >= 5) { score += 25; reasons.push(`ADR สูง ${m.adrPct}%/วัน`); }
  else { score += 15; reasons.push(`ADR ${m.adrPct}%/วัน`); }

  if (m.rvol !== null && m.rvol >= SHORT_TERM_RULES.highRvolThreshold) {
    score += 25;
    reasons.push(`Volume เข้า ${m.rvol}× ค่าเฉลี่ย 20 วัน`);
  } else if (m.rvol !== null && m.rvol >= 1.1) {
    score += 12;
    reasons.push(`Volume ${m.rvol}× ค่าเฉลี่ย`);
  }

  if (m.aboveEma10 && m.ema10ExtensionAtr >= 0 && m.ema10ExtensionAtr <= 1.5) {
    score += 15;
    reasons.push("ระยะห่าง EMA10 กำลังดี ไม่ไล่ราคา");
  }

  if (m.extended) {
    return { ...filled, status: "EXTENDED", setupKind, score, reasons: [...reasons, ...m.extendedReasons], note: "วิ่งไกลเกินไป — ห้ามไล่ราคา รอย่อก่อน" };
  }
  if (setupKind === "WATCH" || score < 55) {
    return { ...filled, status: "WEAK", setupKind, score, reasons, note: "ยังไม่ชัดพอสำหรับเล่นสั้น" };
  }
  return { ...filled, status: "CANDIDATE", setupKind, score, reasons, note: "เข้าเกณฑ์เล่นสั้นเบื้องต้น — เช็ก Halal ข่าว งบ และจุดตัดก่อน" };
}

export function evaluateMarketPulse(items: PulseItem[], now = new Date()): MarketPulseSummary {
  const indices = items.filter((i) => i.group === "INDEX");
  const sectors = items
    .filter((i) => i.group === "SECTOR")
    .sort((a, b) => (b.changePercent ?? -999) - (a.changePercent ?? -999));

  const spy = indices.find((i) => i.symbol === "SPY");
  const qqq = indices.find((i) => i.symbol === "QQQ");
  const bothAbove = spy?.aboveEma20 === true && qqq?.aboveEma20 === true;
  const anyBelow = spy?.aboveEma20 === false || qqq?.aboveEma20 === false;
  const heavyRed = (spy?.changePercent !== null && spy?.changePercent !== undefined && spy.changePercent <= -1) ||
    (qqq?.changePercent !== null && qqq?.changePercent !== undefined && qqq.changePercent <= -1.2);
  const mildRed = (spy?.changePercent ?? 0) < -0.35 && (qqq?.changePercent ?? 0) < -0.35;

  let regime: MarketRegime = "MIXED";
  let headline = "ตลาดก้ำกึ่ง — คัดเฉพาะตัวที่แข็งกว่าตลาดและลดขนาดไม้";
  let advice = "เลือกเฉพาะหุ้นที่อยู่ในกลุ่มนำวันนี้และไม่ไล่ราคา ใช้ความเสี่ยงไม่เกิน 0.5%–1%";

  if (heavyRed || (anyBelow && mildRed)) {
    regime = "DEFENSIVE";
    headline = "ตลาดไม่เอื้อให้เล่นสั้น (Risk-Off) — แนะนำพักมือหรือลดความเสี่ยง";
    advice = "วันที่ดัชนีใหญ่ลงแรงหรืออยู่ใต้ EMA20 การ Breakout มักหลอก (False Breakout) สูงมาก การไม่เทรดคือการรักษาทุนที่ดีที่สุด";
  } else if (bothAbove && !mildRed) {
    regime = "FAVORABLE";
    headline = "ตลาดเอื้อต่อการเล่นสั้น (Risk-On) — SPY และ QQQ ยืนเหนือ EMA20";
    advice = "โฟกัสหุ้นในกลุ่มอุตสาหกรรมสีเขียวด้านบนที่ Volume เข้าและยังไม่ไล่ราคา ยังต้องคุมจุดตัดขาดทุนทุกไม้";
  }

  return { regime, headline, advice, indices, sectors, updatedAt: now.toISOString() };
}

/** Mistake-prevention guardrail checklist before taking any short-term trade. */
export function assessShortTermGuardrails(input: {
  metrics: ShortTermMetrics | null;
  halalReady: boolean;
  halalStatus: "PASS" | "FAIL" | "REVIEW_REQUIRED" | null;
  earningsDaysUntil: number | null;
  earningsLevel: string | null;
  fedLevel: FedLevel | null;
  newsStatus: NewsRiskStatus | null;
  marketRegime: MarketRegime | null;
}): ShortTermGuardrails {
  const blockers: string[] = [];
  const cautions: string[] = [];
  const passed: string[] = [];

  if (input.halalStatus === "FAIL") cautions.push("สถานะ Halal: ไม่ผ่านเกณฑ์เบื้องต้น (ไม่บล็อกการดูแผน — ตรวจซ้ำใน Zoya/Musaffa หรือเลี่ยงถ้าต้องการเฉพาะหุ้นฮาลาล)");
  else if (!input.halalReady) cautions.push("สถานะ Halal: ยังไม่ยืนยันครบ (ไม่บล็อก — แตะเช็ก Zoya/Musaffa เองก่อนเข้า)");
  else passed.push("Halal ผ่านการตรวจสอบแล้ว");

  if (!input.metrics) {
    blockers.push("ไม่มีข้อมูลราคารายวันจริงเพียงพอสำหรับคำนวณ ADR/RVOL");
  } else {
    if (input.metrics.dollarVolume20d < SHORT_TERM_RULES.minDollarVolume20d) {
      blockers.push("สภาพคล่องต่ำกว่า $10M/วัน — เสี่ยง spread กว้างและออกของยากเวลาเล่นสั้น");
    } else passed.push(`สภาพคล่องดี ($${(input.metrics.dollarVolume20d / 1e6).toFixed(0)}M/วัน)`);

    if (input.metrics.adrPct < SHORT_TERM_RULES.minAdrPct) {
      cautions.push(`ADR เพียง ${input.metrics.adrPct}%/วัน — หุ้นเคลื่อนไหวช้า ไม่ค่อยเหมาะกับเล่นสั้น`);
    } else passed.push(`ADR ${input.metrics.adrPct}%/วัน (แกว่งพอสำหรับเล่นสั้น)`);

    if (!input.metrics.aboveEma20) blockers.push("ราคาอยู่ใต้ EMA20 — แนวโน้มระยะสั้นยังอ่อนแอ อย่าสวนเทรนด์");
    else passed.push("ราคาอยู่เหนือ EMA20 (โมเมนตัมระยะสั้นเป็นบวก)");

    if (input.metrics.extended) {
      blockers.push(...input.metrics.extendedReasons);
    } else passed.push("ยังไม่ไล่ราคาเกินเกณฑ์ (ใกล้ EMA10)");
  }

  if (input.earningsLevel === "IMMINENT" || (input.earningsDaysUntil !== null && input.earningsDaysUntil <= 5)) {
    blockers.push(`ใกล้วันประกาศงบ (${input.earningsDaysUntil !== null ? `อีก ~${input.earningsDaysUntil} วัน` : "เร็ว ๆ นี้"}) — ห้ามถือเล่นสั้นข้ามงบ เสี่ยง Gap ทะลุจุดตัด`);
  } else if (input.earningsLevel === "SOON") {
    cautions.push(`งบออกใน ~${input.earningsDaysUntil} วัน — ต้องปิดไม้ก่อนวันงบ`);
  } else if (input.earningsLevel === "CLEAR") {
    passed.push("ไม่มีวันประกาศงบในระยะใกล้");
  }

  if (input.fedLevel === "TODAY" || input.fedLevel === "IMMINENT") {
    cautions.push("ใกล้/ตรงวันประกาศผลประชุม Fed — ตลาดผันผวนแรง ควรลดขนาดไม้หรือรอหลังประกาศ");
  }

  if (input.newsStatus === "NEGATIVE_EVENT") blockers.push("มีข่าวเหตุการณ์ลบสำคัญในช่วง 7 วัน — ห้ามเล่นสั้นสวนข่าวลบ");
  else if (input.newsStatus === "NEGATIVE_PRESSURE") cautions.push("ข่าว 7 วันเอียงลบ — ตรวจหัวข้อข่าวก่อนตัดสินใจ");

  if (input.marketRegime === "DEFENSIVE") cautions.push("ตลาดรวมอยู่ในโหมดไม่เอื้อ (Risk-Off) — ความเสี่ยง False Breakout สูง");
  else if (input.marketRegime === "FAVORABLE") passed.push("ตลาดรวม SPY/QQQ เอื้อต่อการเล่นสั้น");

  const verdict: GuardrailVerdict = blockers.length ? "BLOCKED" : cautions.length ? "CAUTION" : "READY_TO_PLAN";
  return { verdict, blockers, cautions, passed };
}

/** Short-term position sizing with tight stop validation and 2-step Partial Take Profit (+1.5R / +3R). */
export function buildShortTermPlan(input: {
  capitalThb: number;
  usdThbRate: number;
  riskPercent: number;
  entry: number;
  stop: number;
  adrPct: number | null;
  atr14: number;
  nearestResistance: number | null;
}): PartialTpPlan {
  const { capitalThb, usdThbRate, riskPercent, entry, stop, adrPct, atr14, nearestResistance } = input;
  const emptyTp = { r: 0, price: 0, gainPct: 0, sellShares: 0, profitUsd: 0, profitThb: 0, action: "" };
  const fail = (reason: string): PartialTpPlan => ({
    status: "blocked", reason, entry, stop, stopDistancePct: 0, stopInAdr: null, shares: 0, riskPerShare: 0,
    positionUsd: 0, positionThb: 0, positionPct: 0, lossAtStopUsd: 0, lossAtStopThb: 0,
    gapPrice: 0, gapLossUsd: 0, gapLossThb: 0, limitedBy: "RISK", tp1: emptyTp, tp2: emptyTp,
    blendedProfitUsd: 0, blendedProfitThb: 0, blendedR: 0, warnings: [],
  });

  if (!(capitalThb > 0) || !(usdThbRate > 1)) return fail("กรอกงบลงทุน (บาท) และเรต USD/THB ให้ถูกต้อง");
  if (!(entry > 0) || !(stop > 0) || stop >= entry) return fail("จุดตัดขาดทุนต้องต่ำกว่าราคาเข้าซื้อ");
  if (!(riskPercent > 0 && riskPercent <= 2)) return fail("ความเสี่ยงต่อไม้ควรอยู่ระหว่าง 0.5%–1.5%");

  const capitalUsd = capitalThb / usdThbRate;
  const riskBudgetUsd = capitalUsd * (riskPercent / 100);
  const riskPerShare = entry - stop;
  const stopDistancePct = round((riskPerShare / entry) * 100, 2);
  const stopInAdr = adrPct && adrPct > 0 ? round(stopDistancePct / adrPct, 2) : null;

  const sharesByRisk = Math.floor(riskBudgetUsd / riskPerShare);
  const sharesByCap = Math.floor((capitalUsd * (SHORT_TERM_RULES.maxAllocationPct / 100)) / entry);
  const shares = Math.min(sharesByRisk, sharesByCap);
  if (shares < 1) return fail("งบที่ยอมเสียต่อไม้ยังไม่พอซื้อ 1 หุ้นที่ระยะจุดตัดนี้ (ลดระยะ Stop หรือเพิ่มงบ)");

  const limitedBy: "RISK" | "ALLOCATION" = sharesByCap < sharesByRisk ? "ALLOCATION" : "RISK";
  const positionUsd = round(shares * entry, 2);
  const positionThb = round(positionUsd * usdThbRate, 0);
  const positionPct = round((positionUsd / capitalUsd) * 100, 1);
  const lossAtStopUsd = round(shares * riskPerShare, 2);
  const lossAtStopThb = round(lossAtStopUsd * usdThbRate, 0);

  const gapPrice = round(Math.max(0.01, stop - atr14), 2);
  const gapLossUsd = round(shares * (entry - gapPrice), 2);
  const gapLossThb = round(gapLossUsd * usdThbRate, 0);

  const tp1Price = round(entry + riskPerShare * 1.5, 2);
  const tp2Price = round(entry + riskPerShare * 3.0, 2);
  const tp1Shares = shares === 1 ? 1 : Math.floor(shares / 2);
  const tp2Shares = shares - tp1Shares;
  const tp1ProfitUsd = round(tp1Shares * (tp1Price - entry), 2);
  const tp2ProfitUsd = round(tp2Shares * (tp2Price - entry), 2);
  const blendedProfitUsd = round(tp1ProfitUsd + tp2ProfitUsd, 2);
  const blendedR = lossAtStopUsd > 0 ? round(blendedProfitUsd / lossAtStopUsd, 2) : 0;

  const warnings: string[] = [];
  if (stopInAdr !== null && stopInAdr > 1.0) {
    warnings.push(`จุดตัดกว้าง ${stopDistancePct}% (${stopInAdr}× ADR) — กว้างเกิน 1× ADR สำหรับเล่นสั้น แนะนำรอจังหวะที่จุดตัดแคบกว่านี้`);
  }
  if (nearestResistance !== null && nearestResistance > entry && nearestResistance < tp1Price) {
    const rToRes = round((nearestResistance - entry) / riskPerShare, 2);
    warnings.push(`แนวต้านใกล้สุดอยู่ที่ $${nearestResistance.toFixed(2)} (เพียง +${rToRes}R ซึ่งใกล้กว่าเป้าแรก +1.5R) — ระวังติดแนวต้าน`);
  }
  if (riskPercent > 1) {
    warnings.push("โหมดเล่นสั้นแนะนำเสี่ยงไม่เกิน 0.5%–1% ต่อไม้ เพื่อคุม Drawdown เวลาตลาดผันผวน");
  }

  return {
    status: "ready",
    entry: round(entry, 2),
    stop: round(stop, 2),
    stopDistancePct,
    stopInAdr,
    shares,
    riskPerShare: round(riskPerShare, 2),
    positionUsd,
    positionThb,
    positionPct,
    lossAtStopUsd,
    lossAtStopThb,
    gapPrice,
    gapLossUsd,
    gapLossThb,
    limitedBy,
    tp1: {
      r: 1.5,
      price: tp1Price,
      gainPct: round(((tp1Price - entry) / entry) * 100, 2),
      sellShares: tp1Shares,
      profitUsd: tp1ProfitUsd,
      profitThb: round(tp1ProfitUsd * usdThbRate, 0),
      action: shares === 1 ? "ขายปิดกำไรทั้ง 1 หุ้น" : `แบ่งขาย ${tp1Shares} หุ้น (50%) + ยกจุดตัดที่เหลือมาที่ $${entry.toFixed(2)} (เท่าทุน)`,
    },
    tp2: {
      r: 3.0,
      price: tp2Price,
      gainPct: round(((tp2Price - entry) / entry) * 100, 2),
      sellShares: tp2Shares,
      profitUsd: tp2ProfitUsd,
      profitThb: round(tp2ProfitUsd * usdThbRate, 0),
      action: tp2Shares > 0 ? `ขายส่วนที่เหลือ ${tp2Shares} หุ้น หรือ Trailing Stop ใต้ EMA10` : "ปิดครบแล้วที่เป้า 1",
    },
    blendedProfitUsd,
    blendedProfitThb: round(blendedProfitUsd * usdThbRate, 0),
    blendedR,
    warnings,
  };
}

export type TenPctVerdict = "REALISTIC" | "STRETCH" | "UNLIKELY";

export interface TenPctFeasibility {
  verdict: TenPctVerdict;
  headline: string;
  summary: string;
  targetPct: number;
  targetPrice: number | null;
  halfTargetPrice: number | null;
  adrPct: number | null;
  daysAtAdr: number | null;
  tenPctEpisodes: number;
  windowsChecked: number;
  fiveDayHitRatePct: number | null;
  typicalStrong5dPct: number | null;
  resistanceBeforeTarget: { price: number; distancePct: number } | null;
  rrToTarget: number | null;
  reasons: string[];
  caveats: string[];
}

/**
 * Evaluates whether a stock's actual 6-month price behavior, daily speed (ADR%), room to resistance,
 * and risk/reward make a +10% short-swing (1–5 trading days) realistic — using historical OHLCV facts only.
 */
export function analyzeTenPctPotential(input: {
  dailyBars: OhlcvBar[];
  metrics: ShortTermMetrics | null;
  entryPrice: number | null;
  stopPrice: number | null;
  nearestResistance: number | null;
  targetPct?: number;
}): TenPctFeasibility {
  const targetPct = input.targetPct ?? 10;
  const { dailyBars, metrics, entryPrice, stopPrice, nearestResistance } = input;
  const reasons: string[] = [];
  const caveats: string[] = [];

  if (!metrics || entryPrice === null || !(entryPrice > 0)) {
    return {
      verdict: "UNLIKELY",
      headline: "ยังประเมินไม่ได้ (ข้อมูลราคาย้อนหลังไม่พอ)",
      summary: "ไม่มีแท่งราคารายวันเพียงพอสำหรับวัดความเร็วและสถิติการวิ่ง 5 วัน",
      targetPct,
      targetPrice: null,
      halfTargetPrice: null,
      adrPct: null,
      daysAtAdr: null,
      tenPctEpisodes: 0,
      windowsChecked: 0,
      fiveDayHitRatePct: null,
      typicalStrong5dPct: null,
      resistanceBeforeTarget: null,
      rrToTarget: null,
      reasons,
      caveats: ["ต้องมีกราฟรายวันอย่างน้อย 20 แท่งเพื่อวัดนิสัยการวิ่งของหุ้น"],
    };
  }

  const targetPrice = round(entryPrice * (1 + targetPct / 100), entryPrice < 1 ? 4 : 2);
  const halfTargetPrice = round(entryPrice * (1 + targetPct / 200), entryPrice < 1 ? 4 : 2);
  const daysAtAdr = metrics.adrPct > 0 ? round(targetPct / metrics.adrPct, 1) : null;

  // Measure real 5-trading-day forward max upside across the last ~6 months (up to 125 bars).
  const slice = dailyBars.slice(-125);
  const upsides: number[] = [];
  let hitWindows = 0;
  let tenPctEpisodes = 0;
  let cooldownUntil = -1;
  for (let i = 0; i <= slice.length - 6; i++) {
    const baseClose = slice[i]!.close;
    if (!(baseClose > 0)) continue;
    let maxHigh = 0;
    for (let j = i + 1; j <= i + 5; j++) {
      if (slice[j]!.high > maxHigh) maxHigh = slice[j]!.high;
    }
    const upPct = ((maxHigh - baseClose) / baseClose) * 100;
    upsides.push(upPct);
    if (upPct >= targetPct) {
      hitWindows++;
      if (i > cooldownUntil) {
        tenPctEpisodes++;
        cooldownUntil = i + 5;
      }
    }
  }

  const windowsChecked = upsides.length;
  const fiveDayHitRatePct = windowsChecked > 0 ? round((hitWindows / windowsChecked) * 100, 0) : null;
  const sorted = [...upsides].sort((a, b) => a - b);
  const typicalStrong5dPct = sorted.length > 0 ? round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))]!, 1) : null;

  const resistanceBeforeTarget =
    nearestResistance !== null && nearestResistance > entryPrice && nearestResistance < targetPrice
      ? { price: round(nearestResistance, 2), distancePct: round(((nearestResistance - entryPrice) / entryPrice) * 100, 1) }
      : null;

  const rrToTarget =
    stopPrice !== null && stopPrice > 0 && stopPrice < entryPrice
      ? round(targetPct / (((entryPrice - stopPrice) / entryPrice) * 100), 1)
      : null;

  // Build plain-Thai facts & caveats
  if (metrics.adrPct >= 4.5) {
    reasons.push(`วิ่งแรงเฉลี่ย ${metrics.adrPct}%/วัน (ใช้แรงแค่ ~${daysAtAdr} วันในการไป +${targetPct}%)`);
  } else if (metrics.adrPct >= 3.2) {
    reasons.push(`วิ่งเฉลี่ย ${metrics.adrPct}%/วัน (ต้องใช้แรง ~${daysAtAdr} วันถึง +${targetPct}%)`);
  } else {
    caveats.push(`หุ้นวิ่งช้า (ADR แค่ ${metrics.adrPct}%/วัน) — จะหวัง +${targetPct}% ในสัปดาห์เดียวต้องใช้ถึง ~${daysAtAdr ?? "?"} เท่าของรอบปกติ`);
  }

  if (tenPctEpisodes >= 2) {
    reasons.push(`6 เดือนหลังเคยพุ่ง ≥ +${targetPct}% ใน 5 วันถึง ${tenPctEpisodes} รอบ (ช่วงวิ่งแรงปกติ +${typicalStrong5dPct ?? 0}%)`);
  } else if (tenPctEpisodes === 1) {
    caveats.push(`6 เดือนหลังเคยพุ่ง ≥ +${targetPct}% ใน 5 วันแค่ 1 รอบ (ช่วงวิ่งแรงปกติ +${typicalStrong5dPct ?? 0}%)`);
  } else if (windowsChecked > 0) {
    caveats.push(`6 เดือนหลังยังไม่เคยพุ่งถึง +${targetPct}% ใน 5 วันเลย (วิ่งแรงปกติราว +${typicalStrong5dPct ?? 0}%)`);
  }

  if (metrics.aboveEma20) reasons.push("แนวโน้มสั้นอยู่เหนือ EMA20 (แรงซื้อยังคุมเกม)");
  else caveats.push("ราคาอยู่ใต้ EMA20 — โมเมนตัมระยะสั้นยังเป็นฝั่งอ่อนแอ");

  if (metrics.extended) caveats.push("ตอนนี้วิ่งห่างเส้นไปไกลแล้ว (Extended) — อย่าไล่ราคา รอย่อก่อนค่อยลุ้น");
  if (resistanceBeforeTarget) {
    caveats.push(`มีแนวต้านขวางที่ $${resistanceBeforeTarget.price.toFixed(2)} (+${resistanceBeforeTarget.distancePct}%) ก่อนถึงเป้า +${targetPct}% — ควรแบ่งขายล็อกกำไรก่อน`);
  } else {
    reasons.push(`ทางขึ้นสู่เป้า $${targetPrice.toFixed(2)} (+${targetPct}%) ยังไม่ชนแนวต้านใกล้`);
  }

  if (rrToTarget !== null) {
    if (rrToTarget >= 2) reasons.push(`ความคุ้มเสี่ยงสู่ +${targetPct}% อยู่ที่ ${rrToTarget} : 1 (คุ้มที่จะเสี่ยง)`);
    else caveats.push(`จุดคัตค่อนข้างกว้างเมื่อเทียบเป้า +${targetPct}% (ความคุ้มเสี่ยงแค่ ${rrToTarget} : 1)`);
  }

  let verdict: TenPctVerdict;
  let headline: string;
  let summary: string;

  const fastEnough = metrics.adrPct >= 4.0 && (tenPctEpisodes >= 2 || (typicalStrong5dPct ?? 0) >= 9.5);
  const tooSlow = metrics.adrPct < 2.8 || (tenPctEpisodes === 0 && (typicalStrong5dPct ?? 0) < 7.0);

  if (tooSlow || !metrics.aboveEma20) {
    verdict = "UNLIKELY";
    headline = !metrics.aboveEma20
      ? `ยังไม่เหมาะลุ้น +${targetPct}% (แนวโน้มสั้นอ่อนแอ)`
      : `วิ่งช้าเกินไปสำหรับเป้า +${targetPct}% ใน 1–5 วัน`;
    summary = !metrics.aboveEma20
      ? "ราคาอยู่ใต้ EMA20 การฝืนหวัง +10% เสี่ยงโดนหลอกสูง รอให้กลับมายืนเหนือแนวโน้มก่อน"
      : `นิสัยหุ้นตัวนี้วิ่งเฉลี่ยเพียง ${metrics.adrPct}%/วัน (วิ่งแรงปกติ 5 วันแค่ +${typicalStrong5dPct ?? 0}%) เหมาะเล่นถือยาวมากกว่าลุ้น +10% รายสัปดาห์`;
  } else if (fastEnough && !metrics.extended && !resistanceBeforeTarget && (rrToTarget === null || rrToTarget >= 2)) {
    verdict = "REALISTIC";
    headline = `แรงวิ่งถึง +${targetPct}% ไหว (ตามสถิติ 6 เดือน)`;
    summary = `วิ่งเฉลี่ย ${metrics.adrPct}%/วัน เคยพุ่ง ≥ +${targetPct}% ใน 5 วันมาแล้ว ${tenPctEpisodes} รอบ และทางขึ้นยังโล่ง — แนะนำแบ่งขายล็อกครึ่งหนึ่งที่ +5% ($${halfTargetPrice.toFixed(2)}) และคุมจุดคัตเคร่งครัด`;
  } else {
    verdict = "STRETCH";
    headline = `พอมีลุ้น +${targetPct}% แต่มีเงื่อนไขต้องระวัง`;
    summary = resistanceBeforeTarget
      ? `หุ้นมีแรงวิ่งพอ แต่มีแนวต้านขวางแถว $${resistanceBeforeTarget.price.toFixed(2)} (+${resistanceBeforeTarget.distancePct}%) ควรแบ่งขายทำกำไรบางส่วนก่อนถึง +${targetPct}%`
      : metrics.extended
        ? "นิสัยหุ้นวิ่งแรงพอถึง +10% แต่ตอนนี้ราคาวิ่งไกลจากฐานแล้ว รอย่อค่อยหาจังหวะเข้าจะได้เปรียบกว่า"
        : `แรงวิ่งระดับกลาง (${metrics.adrPct}%/วัน) ต้องมี Volume เข้าช่วยหรือใช้เวลา 3–5 วัน — แบ่งขายครึ่งหนึ่งที่ +5% เพื่อลดความเสี่ยง`;
  }

  return {
    verdict,
    headline,
    summary,
    targetPct,
    targetPrice,
    halfTargetPrice,
    adrPct: metrics.adrPct,
    daysAtAdr,
    tenPctEpisodes,
    windowsChecked,
    fiveDayHitRatePct,
    typicalStrong5dPct,
    resistanceBeforeTarget,
    rrToTarget,
    reasons,
    caveats,
  };
}
