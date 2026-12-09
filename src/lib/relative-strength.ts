import type { OhlcvBar } from "../types/market.ts";

/**
 * Relative strength: how a stock moved compared with the market (SPY), Nasdaq 100 (QQQ)
 * and its sector ETF over several horizons, on daily closes aligned by date.
 */
export const HORIZONS = [
  { key: "1W", label: "1 สัปดาห์", days: 5 },
  { key: "1M", label: "1 เดือน", days: 21 },
  { key: "3M", label: "3 เดือน", days: 63 },
  { key: "6M", label: "6 เดือน", days: 126 },
  { key: "1Y", label: "1 ปี", days: 250 },
] as const;
export type HorizonKey = (typeof HORIZONS)[number]["key"];
export type Returns = Partial<Record<HorizonKey, number>>;
export interface Benchmark { symbol: string; label: string; returns: Returns }
export type StrengthVerdict = "STRONGER" | "WEAKER" | "INLINE" | "UNKNOWN";
export interface StrengthView {
  ticker: string;
  asOf: string | null;
  stock: Returns;
  benchmarks: Benchmark[];
  /** Stock price divided by SPY, rebased to 100 at the start (last ~6 months). Rising = beating the market. */
  rsLine: { date: string; value: number }[];
  rsTrend: "RISING" | "FALLING" | "FLAT" | null;
  verdict: StrengthVerdict;
  reading: string[];
}

const day = (iso: string) => iso.slice(0, 10);
const round = (value: number) => Number(value.toFixed(2));

/** Percentage change over each horizon, counted in trading days back from the latest close. */
export function horizonReturns(bars: OhlcvBar[]): Returns {
  const closes = bars.filter((bar) => Number.isFinite(bar.close) && bar.close > 0);
  const last = closes.at(-1);
  const out: Returns = {};
  if (!last) return out;
  for (const h of HORIZONS) {
    const base = closes[closes.length - 1 - h.days];
    if (base) out[h.key] = round((last.close / base.close - 1) * 100);
  }
  return out;
}

/** Ratio of stock to benchmark on shared dates, rebased to 100. */
export function relativeLine(stock: OhlcvBar[], benchmark: OhlcvBar[], days = 126) {
  const bench = new Map(benchmark.map((bar) => [day(bar.date), bar.close]));
  const shared = stock.filter((bar) => bench.get(day(bar.date)) && bar.close > 0).slice(-(days + 1));
  if (shared.length < 2) return [];
  const base = shared[0].close / bench.get(day(shared[0].date))!;
  return shared.map((bar) => ({ date: day(bar.date), value: round(bar.close / bench.get(day(bar.date))! / base * 100) }));
}

/** Map an SEC SIC code to the closest SPDR sector ETF. Rough on purpose: SIC codes are old and broad. */
export function sectorEtfForSic(sic: number | null): { symbol: string; label: string } | null {
  if (sic === null || !Number.isFinite(sic)) return null;
  const in_ = (a: number, b: number) => sic >= a && sic <= b;
  if (in_(3570, 3579) || in_(3600, 3699) || in_(3825, 3829) || in_(7370, 7379)) return { symbol: "XLK", label: "กลุ่มเทคโนโลยี (XLK)" };
  if (in_(2830, 2836) || in_(3841, 3851) || in_(8000, 8099) || in_(8731, 8731)) return { symbol: "XLV", label: "กลุ่มสุขภาพ (XLV)" };
  if (in_(1300, 1399) || in_(2900, 2999)) return { symbol: "XLE", label: "กลุ่มพลังงาน (XLE)" };
  if (in_(4800, 4899) || in_(7810, 7819) || in_(2710, 2741)) return { symbol: "XLC", label: "กลุ่มสื่อสาร (XLC)" };
  if (in_(4900, 4999)) return { symbol: "XLU", label: "กลุ่มสาธารณูปโภค (XLU)" };
  if (sic === 6798 || in_(6500, 6553)) return { symbol: "XLRE", label: "กลุ่มอสังหาฯ (XLRE)" };
  if (in_(6000, 6799)) return { symbol: "XLF", label: "กลุ่มการเงิน (XLF)" };
  if (in_(2000, 2199) || in_(2840, 2844) || in_(5400, 5499)) return { symbol: "XLP", label: "กลุ่มสินค้าจำเป็น (XLP)" };
  if (in_(3711, 3716) || in_(5000, 5999) || in_(7000, 7099) || in_(2300, 2399) || in_(3940, 3949)) return { symbol: "XLY", label: "กลุ่มสินค้าฟุ่มเฟือย (XLY)" };
  if (in_(1000, 1499) || in_(2600, 2699) || in_(2800, 2829) || in_(3300, 3399)) return { symbol: "XLB", label: "กลุ่มวัตถุดิบ (XLB)" };
  if (in_(1500, 1799) || in_(3400, 3569) || in_(3580, 3599) || in_(3700, 3799) || in_(3800, 3824) || in_(4000, 4799) || in_(8700, 8799)) return { symbol: "XLI", label: "กลุ่มอุตสาหกรรม (XLI)" };
  return null;
}

const signed = (value: number) => `${value > 0 ? "+" : ""}${value}%`;

export function buildStrengthView(ticker: string, stockBars: OhlcvBar[], benchmarks: { symbol: string; label: string; bars: OhlcvBar[] }[]): StrengthView {
  const stock = horizonReturns(stockBars);
  const marks = benchmarks.map((b) => ({ symbol: b.symbol, label: b.label, returns: horizonReturns(b.bars) }));
  const spy = benchmarks.find((b) => b.symbol === "SPY");
  const rsLine = spy ? relativeLine(stockBars, spy.bars) : [];
  const recent = rsLine.at(-1)?.value, monthAgo = rsLine.at(-22)?.value;
  const rsTrend = recent === undefined || monthAgo === undefined ? null : recent > monthAgo * 1.02 ? "RISING" : recent < monthAgo * 0.98 ? "FALLING" : "FLAT";
  const spyReturns = marks.find((b) => b.symbol === "SPY")?.returns;
  const diff = (key: HorizonKey) => (stock[key] !== undefined && spyReturns?.[key] !== undefined ? round(stock[key]! - spyReturns[key]!) : null);
  const d3 = diff("3M"), d6 = diff("6M");
  const verdict: StrengthVerdict = d3 === null ? "UNKNOWN" : d3 > 5 && (d6 === null || d6 > 0) ? "STRONGER" : d3 < -5 && (d6 === null || d6 < 0) ? "WEAKER" : "INLINE";
  const reading: string[] = [];
  if (d3 !== null) reading.push(`3 เดือน: ${ticker} ${signed(stock["3M"]!)} เทียบ SPY ${signed(spyReturns!["3M"]!)} → ${d3 >= 0 ? "ดีกว่า" : "แย่กว่า"}ตลาด ${Math.abs(d3)} จุด`);
  const sector = marks.find((b) => b.symbol !== "SPY" && b.symbol !== "QQQ");
  if (sector && stock["3M"] !== undefined && sector.returns["3M"] !== undefined) {
    const ds = round(stock["3M"]! - sector.returns["3M"]!);
    reading.push(`เทียบ${sector.label}: ${ds >= 0 ? "ดีกว่า" : "แย่กว่า"}กลุ่ม ${Math.abs(ds)} จุด${ds < 0 && (sector.returns["3M"] ?? 0) > (spyReturns?.["3M"] ?? 0) ? " — กลุ่มแข็งแต่ตัวหุ้นตามไม่ทัน" : ds > 0 && (sector.returns["3M"] ?? 0) < (spyReturns?.["3M"] ?? 0) ? " — หุ้นแข็งกว่ากลุ่มที่กำลังอ่อน" : ""}`);
  }
  if (rsTrend) reading.push(rsTrend === "RISING" ? "เส้น RS เทียบ SPY ชันขึ้นในเดือนล่าสุด — หุ้นเริ่มวิ่งนำตลาด" : rsTrend === "FALLING" ? "เส้น RS เทียบ SPY ลงในเดือนล่าสุด — หุ้นวิ่งตามหลังตลาด" : "เส้น RS เทียบ SPY ทรงตัวในเดือนล่าสุด");
  reading.push("ตำรา Weinstein / O'Neil: หุ้นที่แข็งกว่าตลาดมักนำในขาขึ้น ส่วนหุ้นที่อ่อนกว่าตลาดมักลงแรงกว่าเมื่อตลาดลง");
  return { ticker, asOf: stockBars.at(-1)?.date ?? null, stock, benchmarks: marks, rsLine, rsTrend, verdict, reading };
}

export interface StrengthRankRow { ticker: string; returns: Returns; vsSpy3M: number | null; vsSpy1M: number | null; rsTrend: StrengthView["rsTrend"]; held: boolean }

/** Watchlist ranking, strongest against SPY over 3 months first. */
export function rankStrength(rows: StrengthRankRow[]) {
  return [...rows].sort((a, b) => (b.vsSpy3M ?? -Infinity) - (a.vsSpy3M ?? -Infinity) || a.ticker.localeCompare(b.ticker));
}
export const STRENGTH_VERDICT: Record<StrengthVerdict, string> = { STRONGER: "แข็งกว่าตลาด", WEAKER: "อ่อนกว่าตลาด", INLINE: "พอ ๆ กับตลาด", UNKNOWN: "ไม่มีข้อมูลพอ" };
