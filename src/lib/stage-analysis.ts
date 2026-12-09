import type { OhlcvBar } from "../types/market.ts";
import { calculateEma } from "./indicators.ts";
import { nyDate } from "./event-watch/early-momentum.ts";
import { closedResearchBars } from "./event-watch/research-context.ts";

/**
 * Weinstein-style stage analysis on completed weekly bars.
 * Starting thresholds (not validated by backtest): a 30-week SMA whose 4-week
 * change stays within ±1% is "flat"; Stage 2/4 need two consecutive weeks.
 */
export const STAGE_RULES = {
  maWeeks: 30,
  slopeLookbackWeeks: 4,
  flatSlopePct: 1,
  priorTrendWeeks: 13,
  priorTrendPct: 3,
  rangeBandPct: 5,
  minWeeks: 34,
} as const;

export type StageNumber = 1 | 2 | 3 | 4;
export type RawStage = "S1" | "S2" | "S3" | "S4" | "T12" | "T34" | "RANGE" | "CONFLICT";
export type StageLabel = "STAGE_1" | "STAGE_2" | "STAGE_3" | "STAGE_4" | "TRANSITION";
export type BuyPosture = "BLOCK" | "WAIT" | "ALLOW";

export interface WeeklyBar { weekStart: string; lastDate: string; open: number; high: number; low: number; close: number; volume: number; }
export interface WeekStage { weekStart: string; close: number; ma30: number; slopePct: number; raw: RawStage; }

export type StageResult =
  | { status: "insufficient"; reason: string; weeks: number }
  | {
      status: "ready";
      label: StageLabel;
      stage: StageNumber | null;
      confirmed: boolean;
      transition: { from: StageNumber | null; to: StageNumber | null } | null;
      posture: BuyPosture;
      asOfWeek: string;
      lastDailyDate: string;
      weeklyClose: number;
      ma30: number;
      ma30SlopePct: number;
      distanceFromMaPct: number;
      ema200: number | null;
      sma200: number | null;
      high52w: number;
      low52w: number;
      fromHighPct: number;
      weeklyVolumeRatio: number | null;
      weeks: number;
      history: WeekStage[];
      reasons: string[];
      changeConditions: string[];
    };

const round = (value: number, digits = 2) => Number(value.toFixed(digits));
const money = (value: number) => `$${value.toFixed(value < 1 ? 4 : 2)}`;
const pct = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const weekdayFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" });

function weekKey(date: Date) {
  const day = new Date(nyDate(date) + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/** Completed New York trading weeks only; the in-progress week is never used. */
export function aggregateCompletedWeeks(bars: OhlcvBar[], observedAt: Date): WeeklyBar[] {
  const closed = closedResearchBars(bars, observedAt);
  const weekend = ["Sat", "Sun"].includes(weekdayFormatter.format(observedAt));
  const current = weekKey(observedAt);
  const groups = new Map<string, WeeklyBar>();
  for (const bar of closed) {
    const key = weekKey(new Date(bar.date));
    if (!weekend && key >= current) continue;
    const prior = groups.get(key);
    groups.set(key, prior
      ? { ...prior, lastDate: bar.date, high: Math.max(prior.high, bar.high), low: Math.min(prior.low, bar.low), close: bar.close, volume: prior.volume + bar.volume }
      : { weekStart: key, lastDate: bar.date, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume });
  }
  // The first bucket may start in the middle of a week.
  return [...groups.values()].slice(1);
}

const sma = (values: number[], length: number, end: number) =>
  end < length || end > values.length ? null : values.slice(end - length, end).reduce((sum, value) => sum + value, 0) / length;

function classifyWeeks(weeks: WeeklyBar[]): WeekStage[] {
  const closes = weeks.map((week) => week.close);
  const output: WeekStage[] = [];
  const { maWeeks, slopeLookbackWeeks, flatSlopePct, priorTrendWeeks, priorTrendPct, rangeBandPct } = STAGE_RULES;
  for (let end = maWeeks + slopeLookbackWeeks; end <= weeks.length; end++) {
    const ma = sma(closes, maWeeks, end)!;
    const earlier = sma(closes, maWeeks, end - slopeLookbackWeeks)!;
    const slopePct = (ma / earlier - 1) * 100;
    const close = closes[end - 1];
    let raw: RawStage;
    if (slopePct > flatSlopePct && close > ma) raw = "S2";
    else if (slopePct < -flatSlopePct && close < ma) raw = "S4";
    else if (Math.abs(slopePct) <= flatSlopePct) {
      const longAgo = sma(closes, maWeeks, end - priorTrendWeeks);
      const change = longAgo ? (ma / longAgo - 1) * 100 : 0;
      const lastTrend = [...output].reverse().find((item) => item.raw === "S2" || item.raw === "S4")?.raw;
      const prior = change > priorTrendPct ? "UP" : change < -priorTrendPct ? "DOWN" : lastTrend === "S2" ? "UP" : lastTrend === "S4" ? "DOWN" : "UNKNOWN";
      if (prior === "UP") raw = close >= ma * (1 - rangeBandPct / 100) ? "S3" : "T34";
      else if (prior === "DOWN") raw = close <= ma * (1 + rangeBandPct / 100) ? "S1" : "T12";
      else raw = "RANGE";
    } else raw = "CONFLICT";
    output.push({ weekStart: weeks[end - 1].weekStart, close: round(close, 4), ma30: round(ma, 4), slopePct: round(slopePct), raw });
  }
  return output;
}

const STABLE: Partial<Record<RawStage, StageNumber>> = { S1: 1, S2: 2, S3: 3, S4: 4 };

export function analyzeStage(dailyBars: OhlcvBar[], observedAt: Date): StageResult {
  const closedDaily = closedResearchBars(dailyBars, observedAt);
  const weeks = aggregateCompletedWeeks(dailyBars, observedAt);
  if (weeks.length < STAGE_RULES.minWeeks || closedDaily.length < 60) {
    return { status: "insufficient", reason: `ต้องมีแท่งรายสัปดาห์ที่จบแล้วอย่างน้อย ${STAGE_RULES.minWeeks} สัปดาห์ (มี ${weeks.length})`, weeks: weeks.length };
  }
  const history = classifyWeeks(weeks);
  const current = history.at(-1)!;
  const previous = history.at(-2);
  const lastStable = [...history].reverse().find((item) => STABLE[item.raw])?.raw;
  const stableBefore = (index: number) => {
    for (let i = index; i >= 0; i--) { const stage = STABLE[history[i].raw]; if (stage) return stage; }
    return null;
  };

  let label: StageLabel; let stage: StageNumber | null; let confirmed = false;
  let transition: { from: StageNumber | null; to: StageNumber | null } | null = null;
  if (current.raw === "S2" || current.raw === "S4") {
    stage = STABLE[current.raw]!;
    confirmed = previous?.raw === current.raw;
    if (confirmed) label = current.raw === "S2" ? "STAGE_2" : "STAGE_4";
    else {
      label = "TRANSITION";
      const from = previous?.raw === "T34" ? 3 : previous?.raw === "T12" ? 1 : stableBefore(history.length - 2);
      transition = { from, to: stage };
    }
  } else if (current.raw === "S1" || current.raw === "S3") {
    stage = STABLE[current.raw]!; label = current.raw === "S1" ? "STAGE_1" : "STAGE_3"; confirmed = previous?.raw === current.raw;
  } else if (current.raw === "T12" || current.raw === "T34") {
    label = "TRANSITION"; transition = current.raw === "T12" ? { from: 1, to: 2 } : { from: 3, to: 4 }; stage = transition.to;
  } else {
    label = "TRANSITION"; transition = { from: lastStable ? STABLE[lastStable]! : null, to: null }; stage = null;
  }

  const posture: BuyPosture = stage === 4 || transition?.to === 4 ? "BLOCK" : label === "STAGE_2" ? "ALLOW" : "WAIT";
  const closes = closedDaily.map((bar) => bar.close);
  const ema = calculateEma(closes, 200);
  const sma200 = closes.length >= 200 ? sma(closes, 200, closes.length) : null;
  const year = closedDaily.slice(-252);
  const high52w = Math.max(...year.map((bar) => bar.high));
  const low52w = Math.min(...year.map((bar) => bar.low));
  const lastClose = closes.at(-1)!;
  const volumes = weeks.map((week) => week.volume);
  const avgVolume = sma(volumes, 10, volumes.length - 1);
  const distance = (current.close / current.ma30 - 1) * 100;

  const reasons = [
    `ราคาปิดสัปดาห์ ${current.weekStart}: ${money(current.close)} ${current.close >= current.ma30 ? "อยู่เหนือ" : "อยู่ใต้"}เส้น 30 สัปดาห์ (${money(current.ma30)}) ${pct(distance)}`,
    `ความชันเส้น 30 สัปดาห์ เทียบ 4 สัปดาห์ก่อน ${pct(current.slopePct)} → ${Math.abs(current.slopePct) <= STAGE_RULES.flatSlopePct ? "แบน" : current.slopePct > 0 ? "ชี้ขึ้น" : "ชี้ลง"} (เกณฑ์แบน ±${STAGE_RULES.flatSlopePct}%)`,
    previous ? `สัปดาห์ก่อนหน้า (${previous.weekStart}) จัดเป็น ${describeRaw(previous.raw)}` : "ไม่มีสัปดาห์ก่อนหน้าให้ยืนยัน",
  ];
  if (ema.status === "ready") reasons.push(`EMA200 รายวัน ${money(ema.value)} · ราคาปิดล่าสุด ${lastClose >= ema.value ? "อยู่เหนือ" : "อยู่ใต้"} (ข้อมูลประกอบ ไม่ใช่ตัวตัดสิน Stage)`);

  return {
    status: "ready", label, stage, confirmed, transition, posture,
    asOfWeek: current.weekStart, lastDailyDate: closedDaily.at(-1)!.date,
    weeklyClose: current.close, ma30: current.ma30, ma30SlopePct: current.slopePct, distanceFromMaPct: round(distance),
    ema200: ema.status === "ready" ? round(ema.value, 4) : null, sma200: sma200 === null ? null : round(sma200, 4),
    high52w: round(high52w, 4), low52w: round(low52w, 4), fromHighPct: round((lastClose / high52w - 1) * 100),
    weeklyVolumeRatio: avgVolume ? round(volumes.at(-1)! / avgVolume) : null,
    weeks: weeks.length, history: history.slice(-8), reasons,
    changeConditions: changeConditions(label, transition, current),
  };
}

function describeRaw(raw: RawStage) {
  return { S1: "Stage 1", S2: "Stage 2", S3: "Stage 3", S4: "Stage 4", T12: "กำลังเปลี่ยน 1→2", T34: "กำลังเปลี่ยน 3→4", RANGE: "แกว่งออกข้าง (แยก 1/3 ไม่ได้)", CONFLICT: "สัญญาณขัดกัน" }[raw];
}

function changeConditions(label: StageLabel, transition: { from: StageNumber | null; to: StageNumber | null } | null, week: WeekStage) {
  const ma = money(week.ma30), flat = STAGE_RULES.flatSlopePct;
  const upper = money(week.ma30 * (1 + STAGE_RULES.rangeBandPct / 100)), lower = money(week.ma30 * (1 - STAGE_RULES.rangeBandPct / 100));
  if (label === "STAGE_4" || transition?.to === 4) return [
    `จะยืนยัน/คงเป็นขาลงถ้าราคาปิดรายสัปดาห์ยังอยู่ใต้ ${ma} และเส้น 30 สัปดาห์ชี้ลงเกิน -${flat}% สองสัปดาห์ติด`,
    `จะเริ่มพ้นขาลง (เข้า Stage 1) เมื่อเส้น 30 สัปดาห์หยุดชี้ลง (ความชันกลับมาอยู่ใน ±${flat}%) — มักใช้เวลาหลายสัปดาห์ถึงหลายเดือน`,
    `ราคาที่ร่วงมากไม่ได้แปลว่าใกล้จุดต่ำสุด — ระหว่างนี้ไม่ควรถัวเฉลี่ยขาลง`,
  ];
  if (label === "STAGE_2" || transition?.to === 2) return [
    `ขาขึ้นจะยืนยันเมื่อราคาปิดรายสัปดาห์อยู่เหนือ ${ma} และเส้นชี้ขึ้นเกิน +${flat}% สองสัปดาห์ติด`,
    `เริ่มเสียขาขึ้นถ้าราคาปิดรายสัปดาห์ต่ำกว่า ${ma} หรือเส้น 30 สัปดาห์เริ่มแบน`,
  ];
  if (label === "STAGE_3") return [
    `ถ้าราคาปิดรายสัปดาห์ต่ำกว่า ${lower} จะเข้าสู่การเปลี่ยนเป็นขาลง (3→4)`,
    `จะกลับเป็นขาขึ้นเมื่อเส้น 30 สัปดาห์กลับมาชี้ขึ้นเกิน +${flat}% พร้อมราคาปิดเหนือเส้น`,
  ];
  if (label === "STAGE_1") return [
    `จะเริ่มขาขึ้น (1→2) เมื่อราคาปิดรายสัปดาห์เหนือ ${upper} และเส้น 30 สัปดาห์เริ่มชี้ขึ้น`,
    `ฐานยังไม่จบตราบที่เส้นยังแบน — รอได้โดยไม่ต้องรีบ`,
  ];
  return [`รอให้ราคากับทิศของเส้น 30 สัปดาห์ (${ma}) ไปทางเดียวกันอย่างน้อย 2 สัปดาห์ก่อนสรุป Stage`];
}

/** Stock return minus benchmark return over the same completed weeks, in percentage points. */
export function relativeStrength(stock: WeeklyBar[], benchmark: WeeklyBar[], weeks = 13) {
  const bench = new Map(benchmark.map((week) => [week.weekStart, week.close]));
  const shared = stock.filter((week) => bench.has(week.weekStart));
  if (shared.length <= weeks) return null;
  const last = shared.at(-1)!, first = shared.at(-1 - weeks)!;
  const stockReturn = (last.close / first.close - 1) * 100;
  const benchReturn = (bench.get(last.weekStart)! / bench.get(first.weekStart)! - 1) * 100;
  return { weeks, stockReturnPct: round(stockReturn), benchmarkReturnPct: round(benchReturn), differencePct: round(stockReturn - benchReturn), asOfWeek: last.weekStart };
}
