import type { OhlcvBar, SplitEvent } from "../types/market.ts";
import { SEGMENT_CHECK } from "./halal-resolution.ts";
import type { PriceZone, PriceZones } from "./price-zones.ts";
import type { StageResult } from "./stage-analysis.ts";
import type { NewsRiskSummary } from "./news-risk.ts";
import type { EarningsOutlook } from "./earnings-calendar.ts";
import type { HalalCheck } from "./halal-resolution.ts";
import type { FedLevel } from "./fed.ts";

/**
 * Stage, market and news never move a zone; they decide how cautious to be with it.
 * "PLAN_ELIGIBLE" only means the checklist passed — not that price will rise.
 */
export type ZoneStatus = "STUDY_ONLY" | "WAIT_CONFIRMATION" | "PLAN_ELIGIBLE";
export type ZoneReaction = "NOT_TESTED" | "TESTING" | "HELD";

export interface ZoneVerdict {
  index: number; low: number; high: number; center: number; touches: number;
  distancePct: number; distanceAtr: number;
  confluence: string[]; reaction: ZoneReaction; reactionNote: string;
  status: ZoneStatus; reasons: string[];
}
export interface RelativeStrengthSummary { weeks: number; stockReturnPct: number; benchmarkReturnPct: number; differencePct: number; asOfWeek: string }
export interface ZoneAssessment {
  overall: ZoneStatus; headline: string;
  blockers: string[]; cautions: string[]; notes: string[];
  /** Plain "what has to happen first" list, in the order a beginner should check it. */
  waitFor: string[];
  zones: ZoneVerdict[];
}
export type { HalalCheck } from "./halal-resolution.ts";
export interface ZoneAssessmentInput {
  mode?: "day" | "swing";
  zones: PriceZones;
  bars: OhlcvBar[];
  stage: StageResult;
  marketStage: StageResult | null;
  relative: RelativeStrengthSummary | null;
  news: NewsRiskSummary;
  halal: HalalCheck;
  earnings: EarningsOutlook | null;
  /** Next FOMC announcement; omitted or null when the Fed calendar could not be read. */
  fed?: { level: FedLevel; message: string; nextEnd: string | null } | null;
  dataFresh: boolean;
  splits: SplitEvent[] | null;
  now: Date;
}

/**
 * Swing uses daily bars: 10 bars ≈ two weeks to confirm a hold, bases over 20% away are old.
 * Day uses 5-minute bars: 24 bars ≈ two hours, and only zones within 5% are relevant intraday.
 */
export const ZONE_RULES = {
  swing: { maxDistancePct: 20, reactionBars: 10, volumeLookbackBars: 30 },
  day: { maxDistancePct: 5, reactionBars: 24, volumeLookbackBars: 78 },
  weakRelativeStrengthPts: -10,
  recentSplitDays: 60,
} as const;
const round = (value: number, digits = 2) => Number(value.toFixed(digits));
const money = (value: number) => `$${value.toFixed(value < 1 ? 4 : 2)}`;
const RANK: Record<ZoneStatus, number> = { STUDY_ONLY: 0, WAIT_CONFIRMATION: 1, PLAN_ELIGIBLE: 2 };

/** Say exactly why Halal is not ready: a failed criterion is different from a missing SEC fact. */
export function halalBlocker(halal: HalalCheck) {
  if (halal.manual?.conflict) return `Halal ไม่ผ่านเกณฑ์ตาม SEC (${halal.failed.join(", ")}) แต่คุณบันทึกว่าผ่าน — ระบบไม่ใช้ผลที่ขัดกับตัวเลขจาก SEC ให้ตรวจทานอีกครั้ง`;
  if (halal.manual?.verdict === "FAIL") return `คุณบันทึกว่า Halal ไม่ผ่าน (${halal.source}) — ไม่ควรซื้อ`;
  if (halal.manual?.stale) return `ผล Halal ที่คุณตรวจไว้หมดอายุ: ${halal.manual.staleReason}`;
  if (halal.status === "FAIL") return `Halal ไม่ผ่านเกณฑ์: ${halal.failed.join(", ") || "มีเกณฑ์ที่ไม่ผ่าน"} (${halal.source}) — ไม่ควรซื้อ`;
  if (halal.status === "REVIEW_REQUIRED" && halal.missing.includes(SEGMENT_CHECK)) return "Halal: เกณฑ์การเงินจาก SEC ผ่านครบ แต่ SEC ไม่แยกรายได้ธุรกิจย่อยที่ไม่ Halal — เทียบกับผู้ให้บริการคัดกรอง (เช่น Zoya, Musaffa) แล้วบันทึกผลตรวจเองพร้อม % รายได้ที่ไม่ Halal";
  if (halal.status === "REVIEW_REQUIRED") return `Halal ต้องตรวจเพิ่ม: ตัดสินจากข้อมูล SEC ไม่ได้ในข้อ ${halal.missing.join(", ") || "บางรายการ"} (ข้อมูลขาดหรือใกล้เส้นเกณฑ์) — ไม่ได้แปลว่าไม่ผ่าน ต้องเปิดงบตรวจเองหรือใช้ผู้ให้บริการคัดกรองที่เชื่อถือได้`;
  if (halal.status === "PASS") return `ผล Halal ผ่าน แต่หลักฐานเก่าหรือไม่ได้มาจาก SEC โดยตรง (${halal.source}) — อัปเดตก่อนใช้`;
  return `ยังไม่มีผล Halal ที่ตรวจสอบได้ (${halal.source}) — ต้องตรวจเองก่อน`;
}

export function stageText(stage: StageResult) {
  if (stage.status !== "ready") return "ยังจัด Stage ไม่ได้";
  if (stage.label === "TRANSITION") {
    const { from, to } = stage.transition ?? { from: null, to: null };
    return `กำลังเปลี่ยน ${from ?? "?"}→${to ?? "?"}`;
  }
  return `Stage ${stage.stage}${stage.confirmed ? "" : " (ยังไม่ยืนยัน 2 สัปดาห์)"}`;
}

/** Did price recently dip into the zone and close back above it, without closing below it? */
export function zoneReaction(bars: OhlcvBar[], zone: PriceZone, mode: "day" | "swing" = "swing"): { reaction: ZoneReaction; note: string } {
  const rules = ZONE_RULES[mode];
  const recent = bars.slice(-rules.reactionBars);
  const last = recent.at(-1);
  if (!last) return { reaction: "NOT_TESTED", note: "ไม่มีแท่งราคาล่าสุด" };
  if (last.close >= zone.low && last.close <= zone.high) return { reaction: "TESTING", note: "ราคาปิดล่าสุดอยู่ในโซน — ยังไม่รู้ว่าจะยืนได้หรือหลุด" };
  // First touch in the window, so a close below the zone after any touch disqualifies the hold.
  const touch = recent.findIndex((bar) => bar.low <= zone.high);
  if (touch < 0) return { reaction: "NOT_TESTED", note: `ราคายังไม่ลงมาแตะโซนใน ${rules.reactionBars} แท่งล่าสุด${mode === "day" ? " (ราว 2 ชั่วโมง)" : " (ราว 2 สัปดาห์)"}` };
  const after = recent.slice(touch);
  if (after.some((bar) => bar.close < zone.low)) return { reaction: "NOT_TESTED", note: "เคยปิดหลุดใต้โซนหลังแตะ — โซนนี้ยังไม่พิสูจน์ว่ารับได้" };
  if (touch < recent.length - 1 && last.close > zone.high && last.close > recent[touch].close) {
    const prior = bars.slice(-rules.volumeLookbackBars, -rules.reactionBars).map((bar) => bar.volume);
    const avg = prior.length ? prior.reduce((a, b) => a + b, 0) / prior.length : 0;
    const volume = avg > 0 ? ` · volume แท่งล่าสุด ${(last.volume / avg).toFixed(1)} เท่าค่าเฉลี่ย` : "";
    return { reaction: "HELD", note: `แตะโซนแล้วปิดกลับเหนือขอบบน ${money(zone.high)}${volume}` };
  }
  return { reaction: "NOT_TESTED", note: "แตะโซนแล้วแต่ยังไม่ปิดกลับเหนือขอบบนอย่างชัดเจน" };
}

function confluence(zone: PriceZone, atr: number, stage: StageResult) {
  const pad = atr * 0.25;
  const inside = (value: number | null) => value !== null && value >= zone.low - pad && value <= zone.high + pad;
  const items: string[] = [];
  if (stage.status === "ready") {
    if (inside(stage.ma30)) items.push(`ตรงกับเส้น 30 สัปดาห์ ${money(stage.ma30)}`);
    if (inside(stage.ema200)) items.push(`ตรงกับ EMA200 รายวัน ${money(stage.ema200!)}`);
    if (inside(stage.sma200)) items.push(`ตรงกับ SMA200 รายวัน ${money(stage.sma200!)}`);
    if (inside(stage.low52w)) items.push(`ตรงกับจุดต่ำสุด 52 สัปดาห์ ${money(stage.low52w)}`);
  }
  if (zone.touches >= 2) items.push(`ราคาเคยกลับตัวแถวนี้ ${zone.touches} ครั้ง`);
  return items;
}

export function assessZones(input: ZoneAssessmentInput): ZoneAssessment | null {
  if (input.zones.status !== "ready") return null;
  const zones = input.zones;
  const blockers: string[] = [], cautions: string[] = [], notes: string[] = [];
  const stage = input.stage;

  if (stage.status !== "ready") blockers.push(`ยังจัด Stage ไม่ได้: ${stage.reason}`);
  else if (stage.posture === "BLOCK") blockers.push(`หุ้นอยู่ช่วงขาลง (${stageText(stage)}) — ไม่ซื้อสวนแนวโน้มและไม่ถัวเฉลี่ยขาลง`);
  else if (stage.posture === "WAIT") cautions.push(`${stageText(stage)} — ยังไม่ใช่ขาขึ้นที่ยืนยันแล้ว รอ Stage 2`);
  if (!input.dataFresh) blockers.push("ข้อมูลราคาเก่า/จำลอง — ใช้ดูย้อนหลังเท่านั้น");
  if (!input.halal.ready) blockers.push(halalBlocker(input.halal));

  const earnings = input.earnings;
  if (!earnings) cautions.push("ตรวจวันประกาศงบไม่ได้ — ตรวจเองก่อนซื้อ");
  else if (earnings.level === "IMMINENT" || earnings.level === "SOON" || earnings.level === "UNKNOWN") cautions.push(earnings.message);
  else notes.push(earnings.message);
  const fed = input.fed;
  if (fed === undefined) { /* caller did not ask for Fed timing */ }
  else if (fed === null || fed.level === "UNKNOWN") notes.push("ตรวจวันประชุม Fed ไม่ได้รอบนี้ — เช็กปฏิทิน FOMC เองก่อนซื้อ");
  else if (fed.level === "TODAY" || fed.level === "IMMINENT") cautions.push(fed.message);
  else notes.push(fed.message);
  if (input.news.status === "NEGATIVE_EVENT") blockers.push(input.news.summary);
  else if (["NEGATIVE_PRESSURE", "NO_CLEAR_SIGNAL", "UNAVAILABLE"].includes(input.news.status)) cautions.push(input.news.summary);
  else notes.push(input.news.summary);

  const market = input.marketStage;
  if (!market || market.status !== "ready") cautions.push("ประเมินแนวโน้มตลาด (SPY) ไม่ได้ — ระวังเพิ่ม");
  else if (market.posture === "BLOCK") cautions.push(`ตลาดรวม SPY ${stageText(market)} — หุ้นส่วนใหญ่มักลงตามตลาด`);
  else notes.push(`ตลาดรวม SPY ${stageText(market)}`);

  if (input.relative) {
    const rs = input.relative;
    const line = `${rs.weeks} สัปดาห์: หุ้น ${rs.stockReturnPct.toFixed(1)}% vs SPY ${rs.benchmarkReturnPct.toFixed(1)}% (ต่าง ${rs.differencePct.toFixed(1)} จุด)`;
    if (rs.differencePct <= ZONE_RULES.weakRelativeStrengthPts) cautions.push(`อ่อนแอกว่าตลาดมาก — ${line}`);
    else notes.push(`ความแข็งแรงเทียบตลาด — ${line}`);
  } else notes.push("คำนวณความแข็งแรงเทียบ SPY ไม่ได้");

  const recentSplit = input.splits?.filter((split) => {
    const age = input.now.getTime() - Date.parse(split.date);
    return Number.isFinite(age) && age >= 0 && age <= ZONE_RULES.recentSplitDays * 86_400_000;
  }).at(-1);
  if (recentSplit) {
    const factor = recentSplit.numerator / recentSplit.denominator;
    notes.push(`แตกหุ้น ${recentSplit.ratio} เมื่อ ${recentSplit.date.slice(0, 10)} — กราฟนี้ปรับย้อนหลังแล้ว ราคาหรือต้นทุนที่จดไว้ก่อนวันนั้นต้อง${factor >= 1 ? "หาร" : "คูณ"}ด้วย ${factor >= 1 ? factor : 1 / factor} ก่อนเทียบ`);
  } else if (input.splits === null) notes.push(input.news.splitMentioned ? "ข่าวกล่าวถึงการแตกหุ้น แต่ดึงข้อมูลแตกหุ้นจาก provider ไม่ได้ — ตรวจวันที่และอัตราเอง" : "ตรวจข้อมูลการแตกหุ้นไม่ได้รอบนี้");
  else if (input.news.splitMentioned) notes.push("ข่าวกล่าวถึงการแตกหุ้น แต่ provider ไม่มีรายการแตกหุ้นใน 60 วัน — ตรวจเอง");

  const mode = input.mode ?? "swing";
  const maxDistance = ZONE_RULES[mode].maxDistancePct;
  const verdicts = zones.supports.map((zone, index): ZoneVerdict => {
    const distancePct = round((zones.referencePrice - zone.high) / zones.referencePrice * 100);
    const distanceAtr = round((zones.referencePrice - zone.high) / zones.atr);
    const { reaction, note } = zoneReaction(input.bars, zone, mode);
    const reasons: string[] = [];
    let status: ZoneStatus = "PLAN_ELIGIBLE";
    if (blockers.length) { status = "STUDY_ONLY"; reasons.push("ติดเงื่อนไขบังคับของหุ้นตัวนี้ (ดูด้านบน)"); }
    if (distancePct > maxDistance) { status = "STUDY_ONLY"; reasons.push(mode === "day" ? `ห่างราคาเกิน ${maxDistance}% — ไกลเกินกว่าจะใช้ในการเทรดระหว่างวัน` : `ห่างราคาเกิน ${maxDistance}% — เป็นฐานเก่า ไม่ใช่ไม้ที่ใช้วางแผนตอนนี้`); }
    if (status !== "STUDY_ONLY") {
      if (cautions.length) { status = "WAIT_CONFIRMATION"; reasons.push("มีข้อควรระวังที่ยังไม่ผ่าน (ดูด้านบน)"); }
      if (reaction !== "HELD") { status = "WAIT_CONFIRMATION"; reasons.push("รอราคาลงมาทดสอบโซนแล้วปิดกลับเหนือขอบบนก่อน"); }
    }
    if (status === "PLAN_ELIGIBLE") reasons.push("ผ่านเช็กลิสต์ — ยังต้องคำนวณจำนวนหุ้นจากเงินที่ยอมเสียได้และวางจุดตัดขาดทุนก่อนซื้อ");
    if (distanceAtr < 1) reasons.push(`ห่างไม่ถึง 1 ATR (${money(zones.atr)}) — การแกว่งปกติวันเดียวก็ทะลุโซนได้`);
    return { index: index + 1, low: zone.low, high: zone.high, center: zone.center, touches: zone.touches, distancePct, distanceAtr, confluence: confluence(zone, zones.atr, stage), reaction, reactionNote: note, status, reasons };
  });

  const overall = verdicts.length ? verdicts.reduce<ZoneStatus>((best, zone) => RANK[zone.status] > RANK[best] ? zone.status : best, "STUDY_ONLY") : blockers.length ? "STUDY_ONLY" : "WAIT_CONFIRMATION";
  const headline = overall === "STUDY_ONLY"
    ? `ศึกษาเท่านั้น — ${blockers[0] ?? "ทุกโซนห่างราคาเกินกว่าจะใช้วางแผน"}`
    : overall === "WAIT_CONFIRMATION"
      ? `รอยืนยัน — ${cautions[0] ?? "ราคายังไม่แสดงว่าโซนรับได้"}`
      : "มีโซนที่ผ่านเช็กลิสต์ — วางแผนต่อได้ แต่ไม่ได้แปลว่าราคาจะขึ้น";
  const waitFor = overall === "PLAN_ELIGIBLE" ? [] : buildWaitFor(input, verdicts, maxDistance);
  return { overall, headline, blockers, cautions, notes, waitFor, zones: verdicts };
}

/** Turn blockers and cautions into concrete things to watch for, most important first. */
function buildWaitFor(input: ZoneAssessmentInput, verdicts: ZoneVerdict[], maxDistance: number) {
  const items: string[] = [];
  const stage = input.stage;
  if (stage.status !== "ready") items.push("มีข้อมูลราคาย้อนหลังพอจะประเมินแนวโน้ม (อย่างน้อย 34 สัปดาห์)");
  else if (stage.posture === "BLOCK") items.push(`ขาลงจบก่อน: ราคาเฉลี่ย 30 สัปดาห์ (${money(stage.ma30)}) หยุดลดลง และราคาปิดรายสัปดาห์กลับขึ้นมาเหนือ ${money(stage.ma30)} — มักใช้เวลาหลายสัปดาห์ถึงหลายเดือน`);
  else if (stage.posture === "WAIT") {
    if (stage.transition?.to === 2) items.push("ยืนยันขาขึ้นอีกอย่างน้อย 1 สัปดาห์ (ราคาปิดรายสัปดาห์ยังอยู่เหนือราคาเฉลี่ย 30 สัปดาห์)");
    else if (stage.label === "STAGE_1") items.push(`เริ่มขาขึ้นก่อน: ราคาปิดรายสัปดาห์เหนือ ${money(stage.ma30 * 1.05)} และราคาเฉลี่ย 30 สัปดาห์เริ่มชี้ขึ้น`);
    else if (stage.label === "STAGE_3") items.push(`กลับเป็นขาขึ้นที่ชัดเจน: ราคาเฉลี่ย 30 สัปดาห์กลับมาชี้ขึ้น (ตอนนี้ ${money(stage.ma30)})`);
    else items.push("ให้ราคากับราคาเฉลี่ย 30 สัปดาห์ไปทางเดียวกันอย่างน้อย 2 สัปดาห์");
  }
  if (!input.dataFresh) items.push("อัปเดตข้อมูลราคาให้เป็นปัจจุบัน");
  if (!input.halal.ready) items.push(input.halal.status === "FAIL" ? "Halal ไม่ผ่านเกณฑ์ — ตามวิธีนี้ไม่ซื้อหุ้นตัวนี้" : input.halal.manual?.stale ? "ตรวจทาน Halal อีกครั้งกับงบงวดล่าสุด แล้วบันทึกผลใหม่" : "ตรวจ Halal เองแล้วบันทึกผล (เปิดงบล่าสุดหรือใช้ผู้ให้บริการคัดกรองที่เชื่อถือได้)");
  if (input.news.status === "NEGATIVE_EVENT") items.push("อ่านข่าวลบให้เข้าใจว่ากระทบธุรกิจแค่ไหน และรอให้ราคาสะท้อนข่าวไปแล้ว");
  else if (input.news.status === "NEGATIVE_PRESSURE") items.push("ข่าวเลิกเอียงลบ (ไม่มีรายงานราคาร่วงใหม่ ๆ)");
  else if (input.news.status === "NO_CLEAR_SIGNAL" || input.news.status === "UNAVAILABLE") items.push("อ่านข่าวต้นฉบับเองว่ามีเรื่องลบสำคัญไหม");
  const earnings = input.earnings;
  if (!earnings || earnings.level === "UNKNOWN") items.push("รู้วันประกาศงบครั้งถัดไป");
  else if (earnings.level === "IMMINENT" || earnings.level === "SOON") items.push(`ผ่านวันประกาศงบ (${earnings.status === "SCHEDULED" ? earnings.nextDate : `ราว ${earnings.windowStart}–${earnings.windowEnd}`}) ไปก่อน`);
  if (input.fed && (input.fed.level === "TODAY" || input.fed.level === "IMMINENT")) items.push(`ผ่านวันประกาศผลประชุม Fed${input.fed.nextEnd ? ` (${input.fed.nextEnd})` : ""} ไปก่อน แล้วดูว่าราคายืนโซนได้ไหม`);
  if (input.marketStage?.status === "ready" && input.marketStage.posture === "BLOCK") items.push("ตลาดรวม (SPY) กลับมาเป็นขาขึ้น — หรือรับรู้ว่าซื้อตอนตลาดขาลงเสี่ยงกว่าปกติ");
  if (input.relative && input.relative.differencePct <= ZONE_RULES.weakRelativeStrengthPts) items.push("หุ้นเลิกอ่อนแอกว่าตลาด (ผลตอบแทน 13 สัปดาห์ใกล้หรือดีกว่า SPY)");
  const nearest = verdicts.find((zone) => zone.distancePct <= maxDistance);
  if (nearest && nearest.reaction !== "HELD") items.push(`ราคาลงมาแตะโซน ${nearest.index} (${money(nearest.low)}–${money(nearest.high)}) แล้วปิดกลับขึ้นเหนือ ${money(nearest.high)}`);
  else if (!nearest) items.push("มีโซนรับใหม่ที่อยู่ใกล้ราคา (ตอนนี้ทุกโซนไกลเกินไป)");
  return items;
}
