import type { OhlcvBar } from "../types/market.ts";

/**
 * Auto-drawn chart patterns from confirmed swing points (2 bars on each side).
 * Patterns are interpretations: the text always says they often fail.
 * Only closed bars should be passed in; nothing is projected beyond the last bar.
 */
export type PatternKind =
  | "CHANNEL_UP" | "CHANNEL_DOWN" | "SYMMETRIC_TRIANGLE" | "ASCENDING_TRIANGLE"
  | "DESCENDING_TRIANGLE" | "RANGE" | "BROADENING" | "DOUBLE_TOP" | "DOUBLE_BOTTOM";
export type PatternStatus = "FORMING" | "BROKEN_UP" | "BROKEN_DOWN" | "CONFIRMED";
export type PatternBias = "UP" | "DOWN" | "NEUTRAL";
export interface PatternLine { from: string; to: string; fromPrice: number; toPrice: number; role: "SUPPORT" | "RESISTANCE" | "NECKLINE" }
export interface ChartPattern {
  kind: PatternKind;
  name: string;
  status: PatternStatus;
  statusText: string;
  bias: PatternBias;
  meaning: string;
  lines: PatternLine[];
  pivots: string[];
}

interface Pivot { index: number; price: number }
const round = (value: number) => Number(value.toFixed(value < 1 ? 4 : 2));

function atrOf(bars: OhlcvBar[], period = 14) {
  if (bars.length <= period) return null;
  let atr = 0;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], prev = bars[i - 1];
    const tr = Math.max(b.high - b.low, Math.abs(b.high - prev.close), Math.abs(b.low - prev.close));
    atr = i <= period ? atr + tr / period : (atr * (period - 1) + tr) / period;
  }
  return atr;
}

/** Swing points confirmed by two bars on each side (same rule as the chart structure layer). */
export function swingPivots(bars: OhlcvBar[]) {
  const highs: Pivot[] = [], lows: Pivot[] = [];
  for (let k = 2; k < bars.length - 2; k++) {
    const neighbors = [bars[k - 2], bars[k - 1], bars[k + 1], bars[k + 2]];
    if (neighbors.every((n) => n.high < bars[k].high)) highs.push({ index: k, price: bars[k].high });
    if (neighbors.every((n) => n.low > bars[k].low)) lows.push({ index: k, price: bars[k].low });
  }
  return { highs, lows };
}

const NAMES: Record<PatternKind, { name: string; bias: PatternBias; meaning: string }> = {
  CHANNEL_UP: { name: "ช่องขาขึ้น", bias: "UP", meaning: "ราคาทำจุดสูงและจุดต่ำสูงขึ้นเรื่อย ๆ — ขาขึ้นในกรอบเวลานี้ เส้นล่างคือแนวรับที่ราคามักเด้ง" },
  CHANNEL_DOWN: { name: "ช่องขาลง", bias: "DOWN", meaning: "ราคาทำจุดสูงและจุดต่ำต่ำลงเรื่อย ๆ — ขาลงในกรอบเวลานี้ เส้นบนคือแนวต้านที่ราคามักถูกกด" },
  SYMMETRIC_TRIANGLE: { name: "สามเหลี่ยมบีบตัว", bias: "NEUTRAL", meaning: "ราคาแกว่งแคบลงเรื่อย ๆ — มักรอทะลุออกทางใดทางหนึ่ง ยังบอกทิศไม่ได้จนกว่าจะทะลุ" },
  ASCENDING_TRIANGLE: { name: "สามเหลี่ยมขาขึ้น", bias: "UP", meaning: "ฐานยกสูงขึ้นแต่ติดแนวต้านเดิม — ตำรามองว่าเอียงไปทางทะลุขึ้น แต่ต้องรอราคาปิดเหนือเส้นบนก่อน" },
  DESCENDING_TRIANGLE: { name: "สามเหลี่ยมขาลง", bias: "DOWN", meaning: "ยอดต่ำลงเรื่อย ๆ แต่ฐานเดิมยังรับอยู่ — ตำรามองว่าเอียงไปทางหลุดลง แต่ต้องรอราคาปิดใต้เส้นล่างก่อน" },
  RANGE: { name: "กรอบออกข้าง", bias: "NEUTRAL", meaning: "ราคาวิ่งในกรอบแนวนอน — ซื้อใกล้ขอบล่าง/ระวังใกล้ขอบบน จนกว่าจะหลุดกรอบ" },
  BROADENING: { name: "กรอบขยายตัว", bias: "NEUTRAL", meaning: "ราคาแกว่งกว้างขึ้นเรื่อย ๆ — ความผันผวนสูง คาดเดายาก ควรระวังเป็นพิเศษ" },
  DOUBLE_TOP: { name: "ยอดคู่ (Double top)", bias: "DOWN", meaning: "ราคาขึ้นไปชนระดับเดิมสองครั้งแล้วไม่ผ่าน — ถ้าหลุดเส้นคอ (จุดต่ำระหว่างสองยอด) ตำรามองว่าเป็นสัญญาณกลับตัวลง" },
  DOUBLE_BOTTOM: { name: "ฐานคู่ (Double bottom)", bias: "UP", meaning: "ราคาลงมาที่ระดับเดิมสองครั้งแล้วเด้ง — ถ้าทะลุเส้นคอ (จุดสูงระหว่างสองฐาน) ตำรามองว่าเป็นสัญญาณกลับตัวขึ้น" },
};

function lineAt(a: Pivot, b: Pivot, index: number) { return a.price + (b.price - a.price) / (b.index - a.index) * (index - a.index); }

export function detectChartPatterns(bars: OhlcvBar[], lookback = 150): ChartPattern[] {
  const window = bars.slice(-lookback);
  const atr = atrOf(window);
  if (window.length < 30 || !atr || atr <= 0) return [];
  const last = window.length - 1, close = window[last].close;
  const date = (index: number) => window[index].date;
  const { highs, lows } = swingPivots(window);
  const tolerance = Math.max(atr * 0.5, close * 0.01);
  const patterns: ChartPattern[] = [];
  const make = (kind: PatternKind, status: PatternStatus, statusText: string, lines: PatternLine[], pivots: Pivot[]): ChartPattern =>
    ({ kind, ...NAMES[kind], status, statusText, lines, pivots: pivots.map((p) => date(p.index)) });

  // 1) Trendlines from the last two swing highs and lows.
  const [h1, h2] = highs.slice(-2), [l1, l2] = lows.slice(-2);
  if (h1 && h2 && l1 && l2 && Math.min(h1.index, l1.index) >= 0) {
    const dir = (a: Pivot, b: Pivot) => (b.price - a.price > tolerance ? "UP" : a.price - b.price > tolerance ? "DOWN" : "FLAT");
    const top = dir(h1, h2), bottom = dir(l1, l2);
    const kind: PatternKind | null =
      top === "UP" && bottom === "UP" ? "CHANNEL_UP" : top === "DOWN" && bottom === "DOWN" ? "CHANNEL_DOWN"
        : top === "DOWN" && bottom === "UP" ? "SYMMETRIC_TRIANGLE" : top === "FLAT" && bottom === "UP" ? "ASCENDING_TRIANGLE"
          : top === "DOWN" && bottom === "FLAT" ? "DESCENDING_TRIANGLE" : top === "FLAT" && bottom === "FLAT" ? "RANGE"
            : top === "UP" && bottom === "DOWN" ? "BROADENING" : null;
    const pivotEnd = Math.max(h2.index, l2.index);
    // Lines must still be apart where the pattern was last confirmed; otherwise it is not a pattern.
    if (kind && lineAt(h1, h2, pivotEnd) > lineAt(l1, l2, pivotEnd)) {
      // Stop the lines at the apex if they meet before the latest bar (narrowing patterns).
      const gap = (index: number) => lineAt(h1, h2, index) - lineAt(l1, l2, index);
      let end = last;
      while (end > pivotEnd && gap(end) <= 0) end--;
      const upper = lineAt(h1, h2, end), lower = lineAt(l1, l2, end);
      const buffer = atr * 0.1;
      const status: PatternStatus = close > upper + buffer ? "BROKEN_UP" : close < lower - buffer ? "BROKEN_DOWN" : "FORMING";
      const statusText = status === "BROKEN_UP" ? "ราคาปิดทะลุเส้นบนแล้ว" : status === "BROKEN_DOWN" ? "ราคาปิดหลุดเส้นล่างแล้ว" : end < last ? "ราคาถึงปลายกรอบแล้วแต่ยังไม่ทะลุทางใด — ยังไม่ชัด" : `ราคายังอยู่ในกรอบ (${round(lower)}–${round(upper)})`;
      patterns.push(make(kind, status, statusText, [
        { from: date(h1.index), to: date(end), fromPrice: round(h1.price), toPrice: round(upper), role: "RESISTANCE" },
        { from: date(l1.index), to: date(end), fromPrice: round(l1.price), toPrice: round(lower), role: "SUPPORT" },
      ], [h1, h2, l1, l2].sort((a, b) => a.index - b.index)));
    }
  }

  // 2) Double top / bottom from the last two swing points of each side.
  const double = (side: "TOP" | "BOTTOM") => {
    const list = side === "TOP" ? highs : lows;
    const [a, b] = list.slice(-2);
    if (!a || !b || b.index - a.index < 5 || Math.abs(a.price - b.price) > tolerance) return;
    const between = window.slice(a.index + 1, b.index);
    if (!between.length) return;
    const neck = side === "TOP" ? Math.min(...between.map((bar) => bar.low)) : Math.max(...between.map((bar) => bar.high));
    const depth = side === "TOP" ? (a.price + b.price) / 2 - neck : neck - (a.price + b.price) / 2;
    if (depth < atr * 1.5) return;
    const after = window.slice(b.index + 1);
    const confirmed = side === "TOP" ? after.some((bar) => bar.close < neck - atr * 0.1) : after.some((bar) => bar.close > neck + atr * 0.1);
    const kind: PatternKind = side === "TOP" ? "DOUBLE_TOP" : "DOUBLE_BOTTOM";
    patterns.push(make(kind, confirmed ? "CONFIRMED" : "FORMING",
      confirmed ? (side === "TOP" ? `ราคาปิดหลุดเส้นคอ ${round(neck)} แล้ว` : `ราคาปิดทะลุเส้นคอ ${round(neck)} แล้ว`) : `ยังไม่ยืนยัน — รอราคาปิด${side === "TOP" ? "ใต้" : "เหนือ"}เส้นคอ ${round(neck)}`,
      [{ from: date(a.index), to: date(last), fromPrice: round(neck), toPrice: round(neck), role: "NECKLINE" },
       { from: date(a.index), to: date(b.index), fromPrice: round(a.price), toPrice: round(b.price), role: side === "TOP" ? "RESISTANCE" : "SUPPORT" }], [a, b]));
  };
  double("TOP");
  double("BOTTOM");
  return patterns;
}
