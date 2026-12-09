import type { HalalAssessment } from "./halal.ts";
import type { DataSourceMeta } from "../types/data-source.ts";
import type { HalalReview } from "../types/portfolio.ts";
import { HALAL_LIMITS } from "./halal-thresholds.ts";

export interface ManualHalal {
  verdict: "PASS" | "FAIL";
  reviewedAt: string;
  source: string;
  impureIncomePct: number | null;
  stale: boolean;
  staleReason: string | null;
  conflict: boolean;
}
export interface HalalCheck {
  ready: boolean;
  status: "PASS" | "FAIL" | "REVIEW_REQUIRED" | null;
  failed: string[];
  missing: string[];
  source: string;
  /** Latest SEC reporting period, used to tell whether a manual review is still current. */
  currentPeriod: string | null;
  manual: ManualHalal | null;
}

export const MANUAL_REVIEW_MAX_DAYS_WITHOUT_SEC = 120;

/** The SEC reporting period behind the financial ratios, e.g. "Q1 2027 · 2026-07-03". */
export function secPeriodOf(assessment: HalalAssessment | null) {
  return assessment?.criteria.find((item) => item.key !== "businessActivity" && !item.informational && item.period && !/unavailable/i.test(item.period))?.period ?? null;
}

/**
 * Combine the automatic SEC screen with the user's own review.
 * A manual PASS only fills gaps (missing facts); it never overrides a computed FAIL,
 * and it expires once a newer SEC period appears. A manual FAIL always blocks.
 */
/** What SEC data cannot show: impermissible revenue mixed into ordinary sales. */
export const SEGMENT_CHECK = "รายได้จากธุรกิจย่อยที่ไม่ Halal (SEC เห็นแค่ดอกเบี้ย) — เทียบกับผู้ให้บริการคัดกรอง แล้วบันทึกผลตรวจเอง";

export function resolveHalal(input: { ticker: string; sec: HalalAssessment | null; secMeta: DataSourceMeta | null; review: HalalReview | null; now: Date }): HalalCheck {
  const sec = input.sec && input.sec.ticker === input.ticker && !/mock/i.test(input.secMeta?.provider ?? "") ? input.sec : null;
  const secFresh = Boolean(sec && input.secMeta?.provider === "SEC EDGAR" && ["LIVE", "FRESH_CACHE"].includes(input.secMeta.status));
  const currentPeriod = secPeriodOf(sec);
  const gates = sec?.criteria.filter((item) => !item.informational);
  const failed = gates?.filter((item) => item.status === "FAIL").map((item) => item.label) ?? [];
  const missing = gates?.filter((item) => item.status === "REVIEW_REQUIRED").map((item) => item.label) ?? [];
  const secSource = input.secMeta ? `${input.secMeta.provider} · ${input.secMeta.status}${input.secMeta.status === "CONFIGURATION_REQUIRED" ? " (ตั้ง SEC_USER_AGENT ใน .env.local)" : ""}` : "ดึงไม่ได้";

  const review = input.review && input.review.ticker === input.ticker ? input.review : null;
  let manual: ManualHalal | null = null;
  if (review) {
    const ageDays = (input.now.getTime() - Date.parse(review.reviewedAt)) / 86_400_000;
    const newerPeriod = Boolean(currentPeriod && review.secPeriodAtReview && currentPeriod !== review.secPeriodAtReview);
    const tooOld = !currentPeriod && (!Number.isFinite(ageDays) || ageDays > MANUAL_REVIEW_MAX_DAYS_WITHOUT_SEC);
    manual = { verdict: review.verdict, reviewedAt: review.reviewedAt, source: review.source, impureIncomePct: review.impureIncomePct,
      stale: review.verdict === "PASS" && (newerPeriod || tooOld),
      staleReason: newerPeriod ? `งบงวดใหม่ (${currentPeriod}) ออกหลังจากที่คุณตรวจ (${review.secPeriodAtReview}) — ต้องตรวจทานอีกครั้ง` : tooOld ? `ตรวจไว้นานกว่า ${MANUAL_REVIEW_MAX_DAYS_WITHOUT_SEC} วัน และเช็กงบใหม่จาก SEC ไม่ได้ — ต้องตรวจทานอีกครั้ง` : null,
      conflict: review.verdict === "PASS" && sec?.status === "FAIL" };
  }
  const reviewedOn = review ? new Date(review.reviewedAt).toISOString().slice(0, 10) : "";

  // Older saved reviews may say PASS with income over the limit: the figure wins over the label.
  const overLimit = review?.verdict === "PASS" && review.impureIncomePct !== null && review.impureIncomePct > HALAL_LIMITS.impermissibleIncomePct;
  if (overLimit) return { ready: false, status: "FAIL", failed: [`รายได้ที่ไม่ Halal ที่คุณบันทึก ${review!.impureIncomePct}% เกินเกณฑ์ ${HALAL_LIMITS.impermissibleIncomePct}%`], missing: [], source: `ผลที่คุณบันทึกเมื่อ ${reviewedOn} · ${review!.source}`, currentPeriod, manual: { ...manual!, stale: false, conflict: false } };

  if (manual?.verdict === "FAIL") return { ready: false, status: "FAIL", failed: ["ผลที่คุณตรวจเอง"], missing: [], source: `คุณบันทึกว่าไม่ผ่าน เมื่อ ${reviewedOn} · ${review!.source}`, currentPeriod, manual };
  if (sec?.status === "FAIL") return { ready: false, status: "FAIL", failed, missing, source: secSource, currentPeriod, manual };
  const manualPass = manual?.verdict === "PASS" && !manual.stale;
  // SEC only shows interest income, not revenue from impermissible business lines inside sales
  // (other screeners differ, e.g. on GOOGL), so a clean SEC screen still needs the user's cross-check.
  if (secFresh && sec?.status === "PASS" && manualPass) return { ready: true, status: "PASS", failed, missing, source: `${secSource} + ผลที่คุณตรวจเองเมื่อ ${reviewedOn} · ${review!.source}`, currentPeriod, manual };
  if (secFresh && sec?.status === "PASS") return { ready: false, status: "REVIEW_REQUIRED", failed, missing: [SEGMENT_CHECK], source: `${secSource} · เกณฑ์การเงินผ่านครบ`, currentPeriod, manual };
  if (manualPass) return { ready: true, status: "PASS", failed, missing, source: `ผลที่คุณตรวจเองเมื่อ ${reviewedOn} · ${review!.source}`, currentPeriod, manual };
  return { ready: false, status: sec?.status ?? null, failed, missing, source: secSource, currentPeriod, manual };
}
