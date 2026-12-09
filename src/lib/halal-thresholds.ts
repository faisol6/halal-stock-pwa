/**
 * Limits of AAOIFI Shari'ah Standard No. 21 as reported by secondary sources
 * (the primary text has not been read for this project — verify before relying on it).
 */
export const HALAL_LIMITS = {
  debtPctOfMarketCap: 30,
  interestBearingPctOfMarketCap: 30,
  impermissibleIncomePct: 5,
} as const;

export const HALAL_STANDARD_LABEL = "คัดกรองเบื้องต้นตามแนว AAOIFI ข้อ 21 (หนี้และเงินที่มีดอกเบี้ย ≤30% ของมูลค่าตลาด · รายได้ต้องห้าม ≤5%)";
