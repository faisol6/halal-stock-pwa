import type { SetupAnalysis } from "../../types/analysis.ts";
import { analysisHeadline } from "../technical/analysis-visibility.ts";

export function researchToolsSummary({ selected, loading, error, analysis }: {
  selected: boolean; loading: boolean; error: string | null; analysis: SetupAnalysis | null;
}) {
  if (!selected) return "เลือกหุ้นเพื่อดูผลตรวจความพร้อม · โซนราคาไม่ใช่คำสั่งซื้อ";
  if (loading) return "กำลังตรวจความพร้อมของหุ้นที่เลือก · ยังไม่ใช่สัญญาณเข้าซื้อ";
  if (error) return "อัปเดตผลวิเคราะห์ไม่สำเร็จ · ผลเดิมยังใช้ยืนยันความพร้อมของแผนปัจจุบันไม่ได้ กรุณาลองใหม่";
  if (analysis) return analysisHeadline(analysis);
  return "ยังไม่มีผลวิเคราะห์ที่ใช้ได้ · ไม่ใช่สัญญาณเข้าซื้อ";
}
