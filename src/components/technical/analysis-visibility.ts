import type { SetupAnalysis } from "../../types/analysis.ts";

export function analysisHeadline(analysis:SetupAnalysis){const codes=new Set(analysis.blockers.map((blocker)=>blocker.code));if(codes.has("STALE_DATA"))return "ยังไม่ควรใช้ตัดสินใจ — ข้อมูลราคาเก่าเกินเกณฑ์ กรุณาอัปเดตข้อมูล";if(codes.has("HALAL_REVIEW")||codes.has("HALAL_FAIL"))return "ยังไม่ควรใช้ตัดสินใจ — ผลคัดกรอง Halal ยังไม่ผ่านหรือยังต้องตรวจเพิ่ม";if(codes.has("LOW_REWARD_RISK"))return "ยังไม่พบจังหวะเข้า — ผลตอบแทนต่อความเสี่ยงต่ำกว่าเกณฑ์ 1.5R";if(analysis.finalLabel==="SETUP"||analysis.finalLabel==="STRONG_SETUP")return "ผ่านเงื่อนไขเบื้องต้น — ตรวจราคา จุดหยุดขาดทุน และขนาดสถานะก่อนตัดสินใจ";return "ยังไม่พบจังหวะเข้า — คะแนนหรือหลักฐานยังไม่ผ่านเกณฑ์";}

export function shouldExposeTradeLevels(analysis: SetupAnalysis) {
  return (
    (analysis.finalLabel === "SETUP" || analysis.finalLabel === "STRONG_SETUP") &&
    analysis.blockers.length === 0 &&
    analysis.riskPlan.status === "ready"
  );
}
