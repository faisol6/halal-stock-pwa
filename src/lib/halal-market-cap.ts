import type { FinancialScreenInput, HalalScreenInput, ScreeningStatus } from "../types/halal.ts";
import type { OhlcvBar, SplitEvent } from "../types/market.ts";
import { HALAL_LIMITS } from "./halal-thresholds.ts";

export const MARKET_CAP_RULES = { averageBars: 252, minBars: 60, maxSharesAgeDays: 200, maxPriceAgeDays: 10 } as const;

export type MarketCap =
  | { status: "unavailable"; reason: string }
  | { status: "ready"; current: number; average: number; averageBars: number; shares: number; splitFactor: number; priceDate: string };

const DAY = 86_400_000;
const billions = (value: number) => `$${(value / 1e9).toFixed(2)} พันล้าน`;

/**
 * Market value from SEC cover-page shares × price. Provider prices are split-adjusted, so a share
 * count dated before a split must be multiplied up, otherwise the value is understated.
 */
export function marketCapFrom(input: { shares: { value: number; asOf: string; approximate?: boolean } | null; bars: OhlcvBar[] | null; splits: SplitEvent[] | null; now: Date }): MarketCap {
  const unavailable = (reason: string): MarketCap => ({ status: "unavailable", reason });
  const { shares, bars, splits, now } = input;
  if (!shares || !(shares.value > 0)) return unavailable("SEC ไม่มีจำนวนหุ้นรวมของบริษัท (เช่น บริษัทที่มีหุ้นหลายคลาส)");
  const sharesAge = (now.getTime() - Date.parse(shares.asOf)) / DAY;
  if (!Number.isFinite(sharesAge) || sharesAge > MARKET_CAP_RULES.maxSharesAgeDays) return unavailable(`จำนวนหุ้นจาก SEC เก่าเกิน ${MARKET_CAP_RULES.maxSharesAgeDays} วัน (${shares.asOf})`);
  if (!bars || bars.length < MARKET_CAP_RULES.minBars) return unavailable(`ต้องมีราคารายวันจริงอย่างน้อย ${MARKET_CAP_RULES.minBars} วัน`);
  const last = bars.at(-1)!;
  if (!(now.getTime() - Date.parse(last.date) <= MARKET_CAP_RULES.maxPriceAgeDays * DAY)) return unavailable("ราคาล่าสุดเก่าเกินไป");
  if (splits === null) return unavailable("ตรวจการแตกหุ้นไม่ได้ จึงยืนยันจำนวนหุ้นไม่ได้");
  const splitFactor = splits.filter((split) => split.date.slice(0, 10) > shares.asOf).reduce((factor, split) => factor * split.numerator / split.denominator, 1);
  const adjusted = shares.value * splitFactor;
  const window = bars.slice(-MARKET_CAP_RULES.averageBars);
  const averagePrice = window.reduce((sum, bar) => sum + bar.close, 0) / window.length;
  if (!(last.close > 0 && averagePrice > 0 && adjusted > 0)) return unavailable("ราคาหรือจำนวนหุ้นไม่ถูกต้อง");
  return { status: "ready", current: last.close * adjusted, average: averagePrice * adjusted, averageBars: window.length, shares: adjusted, splitFactor, priceDate: last.date.slice(0, 10) };
}

const pct = (part: number, whole: number) => Number((part / whole * 100).toFixed(2));

/**
 * The averaging window is not fixed by the standard, so a ratio passes only when it is within the
 * limit against both today's and the average market value, and fails only when over against both.
 */
function judge(amount: number, cap: Extract<MarketCap, { status: "ready" }>, limit: number) {
  const now = pct(amount, cap.current), average = pct(amount, cap.average);
  const status: ScreeningStatus = now <= limit && average <= limit ? "PASS" : now > limit && average > limit ? "FAIL" : "REVIEW_REQUIRED";
  const text = `เทียบมูลค่าตลาดวันนี้ ${now.toFixed(1)}% · เทียบมูลค่าตลาดเฉลี่ย ${cap.averageBars} วัน ${average.toFixed(1)}% · เกณฑ์ ≤ ${limit}%${status === "REVIEW_REQUIRED" ? " — สองวิธีให้ผลต่างกัน อยู่ใกล้เส้น ต้องตรวจเอง" : ""}`;
  return { status, value: Math.max(now, average), text };
}

function unknown(metric: FinancialScreenInput, note: string): FinancialScreenInput {
  return { ...metric, value: null, status: "REVIEW_REQUIRED", note };
}

/** Fill the two market-value ratios from raw SEC amounts. Missing evidence never becomes a pass. */
export function applyMarketCap(input: HalalScreenInput, market: { bars: OhlcvBar[] | null; splits: SplitEvent[] | null; now: Date }): HalalScreenInput {
  const financials = input.financials;
  if (!financials) return input;
  const cap = marketCapFrom({ shares: financials.sharesOutstanding, ...market });
  if (cap.status !== "ready") {
    const note = `คำนวณมูลค่าตลาดไม่ได้: ${cap.reason}`;
    return { ...input, debt: unknown(input.debt, note), interestBearingSecurities: unknown(input.interestBearingSecurities, note) };
  }
  const basis = `มูลค่าตลาด ณ ${cap.priceDate} ${billions(cap.current)} (หุ้น ${(cap.shares / 1e6).toFixed(1)} ล้าน ณ ${financials.sharesOutstanding!.asOf}${financials.sharesOutstanding!.approximate ? " — ใช้จำนวนหุ้นเฉลี่ยถ่วงน้ำหนักแทน เพราะ SEC ไม่มีจำนวนหุ้นรวม (ค่าประมาณ)" : ""}${cap.splitFactor !== 1 ? ` ปรับแตกหุ้น ×${cap.splitFactor}` : ""})`;

  let debt: FinancialScreenInput;
  if (!financials.debt) debt = unknown(input.debt, "ไม่พบตัวเลขหนี้ใน SEC — การไม่มีตัวเลขไม่ได้แปลว่าไม่มีหนี้ ต้องเปิดงบตรวจเอง");
  else {
    const result = judge(financials.debt.value, cap, HALAL_LIMITS.debtPctOfMarketCap);
    debt = { ...input.debt, value: result.value, status: result.status, note: `หนี้ที่รายงาน ${billions(financials.debt.value)} · ${result.text} · ${basis} · ไม่รวมภาระเช่าดำเนินงาน` };
  }

  let securities: FinancialScreenInput;
  const upper = financials.interestBearingUpper, lower = financials.interestBearingLower;
  if (!upper) securities = unknown(input.interestBearingSecurities, "ไม่พบตัวเลขเงินสดใน SEC");
  else {
    const high = judge(upper.value, cap, HALAL_LIMITS.interestBearingPctOfMarketCap);
    if (high.status === "PASS") securities = { ...input.interestBearingSecurities, value: high.value, status: "PASS", note: `นับเงินสดและเงินลงทุนทั้งหมดที่รายงาน ${billions(upper.value)} (นับเผื่อไว้สูงสุด) · ${high.text}` };
    else {
      const low = lower ? judge(lower.value, cap, HALAL_LIMITS.interestBearingPctOfMarketCap) : null;
      securities = low?.status === "FAIL"
        ? { ...input.interestBearingSecurities, value: low.value, status: "FAIL", note: `เฉพาะตราสารหนี้ที่รายงาน ${billions(lower!.value)} ก็เกินเกณฑ์แล้ว · ${low.text}` }
        : { ...input.interestBearingSecurities, value: high.value, status: "REVIEW_REQUIRED", note: `ถ้านับเงินสดและเงินลงทุนทั้งหมด ${billions(upper.value)} จะเกินหรือใกล้เกณฑ์ แต่ SEC ไม่ได้แยกว่าส่วนไหนได้ดอกเบี้ย · ${high.text}` };
    }
  }
  return { ...input, debt, interestBearingSecurities: securities };
}
