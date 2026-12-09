import type { BlockedRiskPlan, RiskPlan } from "../types/analysis.ts";

export interface RiskPlanInput {
  portfolioUsd: number;
  riskPercent: number;
  entry: number;
  support: number | null;
  vwap: number | null;
  atr: number;
  resistance: number | null;
  maxAllocationPercent?: number;
}

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const blocked = (reason: string): BlockedRiskPlan => ({ status: "blocked", reason });

export function buildRiskPlan(input: RiskPlanInput): RiskPlan | BlockedRiskPlan {
  const numbers = [input.portfolioUsd, input.riskPercent, input.entry, input.atr];
  if (numbers.some((value) => !Number.isFinite(value)) || input.portfolioUsd <= 0 || input.entry <= 0 || input.atr <= 0) {
    return blocked("ข้อมูลเงินทุน ราคาเข้า หรือ ATR ไม่ถูกต้อง");
  }
  if (![0.5, 1, 2].includes(input.riskPercent)) {
    return blocked("ระดับความเสี่ยงต้องเป็น 0.5%, 1% หรือ 2% เท่านั้น");
  }

  const levels = [input.support, input.vwap].filter(
    (value): value is number => value !== null && Number.isFinite(value) && value > 0 && value < input.entry,
  );
  if (levels.length === 0) return blocked("ไม่มีแนวรับหรือ VWAP ที่ใช้กำหนดจุดหยุดขาดทุนได้");

  const stop = Math.min(...levels) - input.atr * 0.25;
  const perShareRisk = input.entry - stop;
  if (!Number.isFinite(stop) || stop <= 0 || stop >= input.entry || perShareRisk <= 0) {
    return blocked("จุดหยุดขาดทุนไม่ถูกต้อง");
  }
  if (input.resistance === null || !Number.isFinite(input.resistance) || input.resistance <= input.entry) {
    return blocked("ไม่มีแนวต้านที่ใช้ประเมินผลตอบแทนได้");
  }

  const availableRewardRisk = (input.resistance - input.entry) / perShareRisk;
  if (availableRewardRisk < 1.5) return blocked("อัตราผลตอบแทนต่อความเสี่ยงต่ำกว่า 1.5R");

  const allocationPercent = input.maxAllocationPercent ?? 15;
  if (!Number.isFinite(allocationPercent) || allocationPercent <= 0 || allocationPercent > 100) {
    return blocked("เพดานสัดส่วนเงินลงทุนไม่ถูกต้อง");
  }
  const riskAmountUsd = input.portfolioUsd * (input.riskPercent / 100);
  const sharesByRisk = Math.floor(riskAmountUsd / perShareRisk);
  const sharesByAllocation = Math.floor((input.portfolioUsd * allocationPercent / 100) / input.entry);
  const plannedShares = Math.min(sharesByRisk, sharesByAllocation);
  if (plannedShares < 1) return blocked("เงินทุนไม่พอซื้ออย่างน้อยหนึ่งหุ้นภายใต้ข้อจำกัดความเสี่ยง");

  return {
    status: "ready",
    entry: round(input.entry),
    stop: round(stop),
    targets: [round(input.entry + perShareRisk), round(input.entry + perShareRisk * 1.5), round(input.entry + perShareRisk * 2)],
    targetMultiples: [1, 1.5, 2],
    portfolioUsd: round(input.portfolioUsd),
    riskPercent: input.riskPercent as 0.5 | 1 | 2,
    riskAmountUsd: round(riskAmountUsd),
    perShareRiskUsd: round(perShareRisk),
    sharesByRisk,
    sharesByAllocation,
    plannedShares,
    positionValueUsd: round(plannedShares * input.entry),
    modeledMaxLossUsd: round(plannedShares * perShareRisk),
    availableRewardRisk: round(availableRewardRisk),
    disclaimer: "แบบจำลองนี้ไม่รวม gap, slippage, ค่าธรรมเนียม หรือการเติมคำสั่งที่คลาดเคลื่อน และไม่รับประกันกำไร",
  };
}
