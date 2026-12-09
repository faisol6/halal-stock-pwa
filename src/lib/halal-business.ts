import type { ScreeningStatus } from "../types/halal.ts";

/**
 * Preliminary core-business screen from the SEC industry code (SIC). It sees only the main
 * industry label, never the revenue mix, so anything unclear stays REVIEW_REQUIRED.
 */
const PROHIBITED_SIC: [number, number, string][] = [
  [2011, 2013, "บรรจุ/แปรรูปเนื้อสัตว์ (อาจรวมเนื้อหมู)"],
  [2082, 2085, "เครื่องดื่มแอลกอฮอล์"],
  [2100, 2199, "ยาสูบ"],
  [5180, 5182, "ค้าส่งเครื่องดื่มแอลกอฮอล์"],
  [5813, 5813, "สถานดื่มแอลกอฮอล์"],
  [6000, 6199, "ธนาคาร/สินเชื่อดอกเบี้ย"],
  [6300, 6411, "ประกันภัยแบบทั่วไป"],
];
const REVIEW_SIC: [number, number, string][] = [
  [3480, 3489, "อาวุธ"],
  [3760, 3769, "ขีปนาวุธ/อากาศยานทางทหาร"],
  [4830, 4899, "สื่อ/กระจายเสียง"],
  [5810, 5812, "ร้านอาหาร (อาจขายแอลกอฮอล์/หมู)"],
  [6200, 6299, "นายหน้า/บริการการเงิน"],
  [6700, 6799, "โฮลดิ้ง/กองทุน/ทรัสต์"],
  [7000, 7099, "โรงแรม (อาจมีคาสิโน/แอลกอฮอล์)"],
  [7800, 7999, "บันเทิง/การพนัน/สันทนาการ"],
];
const PROHIBITED_WORDS = ["bank", "interest lending", "casino", "gambling", "alcohol", "distilled", "malt beverages", "wines", "tobacco", "cigarette", "pork", "insurance", "mortgage"];
const REVIEW_WORDS = ["beverage", "entertainment", "amusement", "broadcasting", "motion picture", "hotel", "eating", "finance", "investment", "ordnance", "guided missiles", "blank checks"];
const ALLOWED_WORDS = ["computer", "software", "semiconductor", "electronic", "technology", "storage"];

export function screenBusiness(sic: string, description: string): { status: ScreeningStatus; reason: string } {
  const code = Number(sic);
  const text = description.toLowerCase();
  const inRange = (list: [number, number, string][]) => (Number.isFinite(code) ? list.find(([from, to]) => code >= from && code <= to)?.[2] : undefined);
  const prohibited = inRange(PROHIBITED_SIC) ?? PROHIBITED_WORDS.find((word) => text.includes(word));
  if (prohibited) return { status: "FAIL", reason: `ธุรกิจหลักอยู่ในกลุ่มต้องห้าม (${prohibited})` };
  const review = inRange(REVIEW_SIC) ?? REVIEW_WORDS.find((word) => text.includes(word));
  if (review) return { status: "REVIEW_REQUIRED", reason: `กลุ่มธุรกิจนี้ต้องดูสัดส่วนรายได้เอง (${review})` };
  if (ALLOWED_WORDS.some((word) => text.includes(word))) return { status: "PASS", reason: "ไม่พบกลุ่มต้องห้ามจากรหัสอุตสาหกรรม — ยังไม่ได้ตรวจสัดส่วนรายได้ภายในบริษัท" };
  return { status: "REVIEW_REQUIRED", reason: "รหัสอุตสาหกรรมกว้างเกินกว่าจะสรุปได้ ต้องอ่านลักษณะธุรกิจเอง" };
}
