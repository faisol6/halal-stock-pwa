import type { OhlcvBar } from "../types/market.ts";

/**
 * Linear-regression trend channel on closed bars.
 * The middle line is the best straight line through the closes; the edges are drawn
 * through the furthest high above it and the furthest low below it, so every bar in the
 * window sits inside. The window length is picked from a few candidates by the best fit (R²).
 * Nothing is projected beyond the last closed bar.
 */
export type ChannelDirection = "UP" | "DOWN" | "FLAT";
export type ChannelQuality = "CLEAR" | "FAIR" | "WEAK";
export interface TrendChannel {
  direction: ChannelDirection;
  quality: ChannelQuality;
  r2: number;
  bars: number;
  from: string;
  to: string;
  /** Prices of each line at the first and last bar of the window. */
  upperStart: number; upperEnd: number;
  midStart: number; midEnd: number;
  lowerStart: number; lowerEnd: number;
  close: number;
  /** 0% = lower edge, 100% = upper edge (by the last close). */
  positionPct: number;
  widthPct: number;
  /** Change of the middle line over the window. */
  changePct: number;
  toUpperPct: number;
  toLowerPct: number;
}

const CANDIDATES = [40, 60, 90, 120, 160];
const MIN_BARS = 30;
const FLAT_PCT = 3;
const round = (value: number) => Number(value.toFixed(Math.abs(value) < 1 ? 4 : 2));
const pct = (value: number) => Number(value.toFixed(1));

function fit(window: OhlcvBar[]) {
  const n = window.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  window.forEach((bar, x) => { sx += x; sy += bar.close; sxx += x * x; sxy += x * bar.close; });
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const intercept = (sy - slope * sx) / n;
  const mean = sy / n;
  let ssRes = 0, ssTot = 0, above = 0, below = 0;
  window.forEach((bar, x) => {
    const mid = intercept + slope * x;
    ssRes += (bar.close - mid) ** 2;
    ssTot += (bar.close - mean) ** 2;
    above = Math.max(above, bar.high - mid);
    below = Math.min(below, bar.low - mid);
  });
  return { slope, intercept, r2: ssTot > 0 ? 1 - ssRes / ssTot : 0, above, below };
}

export function detectTrendChannel(bars: OhlcvBar[], candidates = CANDIDATES): TrendChannel | null {
  const usable = bars.filter((bar) => [bar.open, bar.high, bar.low, bar.close].every(Number.isFinite));
  const lengths = candidates.filter((length) => length <= usable.length && length >= MIN_BARS);
  if (!lengths.length && usable.length >= MIN_BARS) lengths.push(usable.length);
  if (!lengths.length) return null;
  // Prefer the window whose closes follow a straight line best; ties go to the longer window.
  const best = lengths.map((length) => ({ length, ...fit(usable.slice(-length)) }))
    .reduce((a, b) => (b.r2 > a.r2 + 0.02 || (Math.abs(b.r2 - a.r2) <= 0.02 && b.length > a.length) ? b : a));
  const window = usable.slice(-best.length);
  const last = window.length - 1;
  const midStart = best.intercept, midEnd = best.intercept + best.slope * last;
  const upperEnd = midEnd + best.above, lowerEnd = midEnd + best.below;
  const close = window[last].close;
  if (!(midStart > 0 && upperEnd > lowerEnd)) return null;
  const changePct = (midEnd - midStart) / midStart * 100;
  const direction: ChannelDirection = changePct > FLAT_PCT ? "UP" : changePct < -FLAT_PCT ? "DOWN" : "FLAT";
  const r2 = Number(best.r2.toFixed(2));
  return {
    direction,
    quality: r2 >= 0.7 ? "CLEAR" : r2 >= 0.4 ? "FAIR" : "WEAK",
    r2,
    bars: window.length,
    from: window[0].date,
    to: window[last].date,
    upperStart: round(midStart + best.above), upperEnd: round(upperEnd),
    midStart: round(midStart), midEnd: round(midEnd),
    lowerStart: round(midStart + best.below), lowerEnd: round(lowerEnd),
    close: round(close),
    positionPct: Math.round(Math.min(100, Math.max(0, (close - lowerEnd) / (upperEnd - lowerEnd) * 100))),
    widthPct: pct((upperEnd - lowerEnd) / midEnd * 100),
    changePct: pct(changePct),
    toUpperPct: pct((upperEnd - close) / close * 100),
    toLowerPct: pct((close - lowerEnd) / close * 100),
  };
}

export const CHANNEL_NAME: Record<ChannelDirection, string> = { UP: "กรอบขาขึ้น", DOWN: "กรอบขาลง", FLAT: "กรอบออกข้าง" };
export const CHANNEL_QUALITY: Record<ChannelQuality, string> = { CLEAR: "เส้นชัด", FAIR: "พอใช้", WEAK: "ไม่ชัด" };

/** Plain-Thai reading of where the price sits, framed as a plan, never as an instruction. */
export function describeChannel(channel: TrendChannel): string[] {
  const p = channel.positionPct;
  const zone = p >= 80 ? "ชิดขอบบน" : p <= 20 ? "ชิดขอบล่าง" : p >= 60 ? "ค่อนไปทางขอบบน" : p <= 40 ? "ค่อนไปทางขอบล่าง" : "อยู่กลางกรอบ";
  const lines = [`ราคาอยู่ ${p}% ของ${CHANNEL_NAME[channel.direction]} (${zone}) · ห่างขอบบน ${channel.toUpperPct}% · ห่างขอบล่าง ${channel.toLowerPct}%`];
  if (channel.direction === "UP") {
    lines.push(p >= 80
      ? "ตามตำรา ขอบบนของกรอบขาขึ้นมักมีแรงขายทำกำไร — ซื้อเพิ่มตรงนี้ได้เปรียบน้อย ระยะถึงจุดตัด (ใต้ขอบล่าง) ไกล"
      : p <= 25
        ? `ราคาลงมาใกล้ขอบล่างของกรอบขาขึ้น — จุดที่คนเล่นตามกรอบเฝ้าดู ถ้าราคาปิดหลุด $${channel.lowerEnd} ถือว่ากรอบเสีย`
        : "ราคาอยู่กลางกรอบ — คนเล่นตามกรอบมักรอให้ย่อใกล้ขอบล่างก่อน เพื่อวางจุดตัดได้ใกล้");
  } else if (channel.direction === "DOWN") {
    lines.push(p >= 75
      ? `ราคาเด้งขึ้นมาใกล้ขอบบนของกรอบขาลง — ตามตำรามักถูกกดลงตรงนี้ ต้องปิดเหนือ $${channel.upperEnd} ก่อนจึงจะเรียกว่าหลุดกรอบขาลง`
      : "ยังอยู่ในกรอบขาลง — ราคาใกล้ขอบล่างไม่ได้แปลว่าถูก แนวโน้มยังลง");
  } else {
    lines.push(p >= 80 ? "ราคาชิดขอบบนของกรอบออกข้าง — มักถูกขายจนกว่าจะปิดทะลุขึ้นได้" : p <= 20 ? "ราคาชิดขอบล่างของกรอบออกข้าง — มักมีแรงซื้อจนกว่าจะปิดหลุดลง" : "ราคาแกว่งกลางกรอบ ยังไม่มีทิศชัด");
  }
  if (channel.quality === "WEAK") lines.push("ราคาไม่ได้วิ่งเป็นเส้นตรงชัด (R² ต่ำ) — กรอบนี้ใช้อ้างอิงได้น้อย");
  return lines;
}
