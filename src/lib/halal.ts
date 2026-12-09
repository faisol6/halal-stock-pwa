import type { HalalScreenInput, ScreeningStatus } from "../types/halal.ts";

export type HalalCriterionKey =
  | "businessActivity"
  | "debt"
  | "interestBearingSecurities"
  | "impermissibleIncome"
  | "receivablesToAssets";

export interface HalalCriterion {
  key: HalalCriterionKey;
  label: string;
  value: number | string | null;
  threshold: number | null;
  unit: "PERCENT" | "TEXT";
  status: ScreeningStatus;
  explanation: string;
  period: string;
  source: string;
  /** Shown for context only; never affects the overall result. */
  informational?: boolean;
}

export interface HalalAssessment {
  ticker: string;
  standard: string;
  status: ScreeningStatus;
  criteria: HalalCriterion[];
  disclaimer: string;
}

function financialCriterion(
  key: Exclude<HalalCriterionKey, "businessActivity">,
  label: string,
  input: HalalScreenInput["debt"],
): HalalCriterion {
  const status: ScreeningStatus =
    input.status ??
    (input.value === null
      ? "REVIEW_REQUIRED"
      : input.value <= input.threshold
        ? "PASS"
        : "FAIL");

  return {
    key,
    label,
    value: input.value,
    threshold: input.threshold,
    unit: input.unit,
    status,
    explanation:
      input.note ??
      (input.value === null
        ? "ข้อมูลไม่ครบ / Required financial fact is missing."
        : `${input.value.toFixed(1)}% ${status === "PASS" ? "ไม่เกิน" : "เกิน"}เกณฑ์ ${input.threshold.toFixed(1)}%`),
    period: input.period,
    source: input.source,
  };
}

export function screenHalalStatus(input: HalalScreenInput): HalalAssessment {
  const criteria: HalalCriterion[] = [
    {
      key: "businessActivity",
      label: "Business Activity",
      value: input.businessActivity.summary,
      threshold: null,
      unit: "TEXT",
      status: input.businessActivity.status,
      explanation: input.businessActivity.summary,
      period: input.businessActivity.period,
      source: input.businessActivity.source,
    },
    financialCriterion("debt", "หนี้ที่มีดอกเบี้ย / มูลค่าตลาด", input.debt),
    financialCriterion(
      "interestBearingSecurities",
      "เงินฝากและตราสารที่มีดอกเบี้ย / มูลค่าตลาด",
      input.interestBearingSecurities,
    ),
    financialCriterion(
      "impermissibleIncome",
      "รายได้ต้องห้าม (ดอกเบี้ย) / รายได้รวม",
      input.impermissibleIncome,
    ),
    {
      ...financialCriterion(
        "receivablesToAssets",
        "ลูกหนี้ / สินทรัพย์รวม (ข้อมูลประกอบ)",
        input.receivablesToAssets,
      ),
      informational: true,
    },
  ];
  const gates = criteria.filter((item) => !item.informational);
  const status: ScreeningStatus = gates.some((item) => item.status === "FAIL")
    ? "FAIL"
    : gates.some((item) => item.status === "REVIEW_REQUIRED")
      ? "REVIEW_REQUIRED"
      : "PASS";

  return {
    ticker: input.ticker,
    standard: input.standard,
    status,
    criteria,
    disclaimer:
      "ผลนี้เป็นการคัดกรองเบื้องต้นจากหลักฐานที่ระบุ ไม่ใช่คำวินิจฉัยศาสนาหรือคำแนะนำลงทุน โปรดตรวจสอบกับผู้เชี่ยวชาญ Sharia และเอกสารล่าสุด",
  };
}
