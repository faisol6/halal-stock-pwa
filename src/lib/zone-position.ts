/**
 * Position size for a buy-zone plan: shares are limited both by the money you accept
 * losing at the stop and by a cap on how much of the portfolio sits in one stock.
 * Fees, slippage, taxes and FX movement are not modelled.
 */
export interface ZonePositionInput {
  capitalThb: number;
  usdThbRate: number;
  riskPercent: number;
  maxAllocationPercent?: number;
  entry: number;
  stop: number;
  target: number | null;
  atr: number;
}

export type ZonePosition =
  | { status: "blocked"; reason: string }
  | {
      status: "ready";
      capitalUsd: number;
      entry: number; stop: number; target: number | null;
      riskBudgetUsd: number; riskBudgetThb: number;
      perShareRisk: number; stopDistancePct: number;
      sharesByRisk: number; sharesByAllocation: number; shares: number;
      limitedBy: "RISK" | "ALLOCATION";
      positionUsd: number; positionThb: number; positionPctOfCapital: number;
      lossAtStopUsd: number; lossAtStopThb: number;
      gapLossUsd: number; gapLossThb: number; gapPrice: number;
      gainAtTargetUsd: number | null; rewardRisk: number | null;
      warnings: string[];
    };

export const POSITION_RULES = { riskChoices: [0.5, 1, 2] as const, maxAllocationPercent: 15, minRewardRisk: 1.5, maxStopDistancePct: 20 } as const;
const round = (value: number, digits = 2) => Math.round((value + Number.EPSILON) * 10 ** digits) / 10 ** digits;
const blocked = (reason: string): ZonePosition => ({ status: "blocked", reason });

export function buildZonePosition(input: ZonePositionInput): ZonePosition {
  const { capitalThb, usdThbRate, riskPercent, entry, stop, atr } = input;
  const allocation = input.maxAllocationPercent ?? POSITION_RULES.maxAllocationPercent;
  if (![capitalThb, usdThbRate, entry, stop, atr].every((value) => Number.isFinite(value) && value > 0)) return blocked("กรอกเงินทุนและอัตราแลกเปลี่ยนเป็นตัวเลขที่มากกว่า 0");
  if (!(POSITION_RULES.riskChoices as readonly number[]).includes(riskPercent)) return blocked("ความเสี่ยงต่อรายการเลือกได้ 0.5%, 1% หรือ 2% เท่านั้น");
  if (!Number.isFinite(allocation) || allocation <= 0 || allocation > 100) return blocked("เพดานสัดส่วนเงินลงทุนไม่ถูกต้อง");
  if (stop >= entry) return blocked("จุดตัดขาดทุนต้องต่ำกว่าราคาซื้อ");
  const perShareRisk = entry - stop;
  const stopDistancePct = perShareRisk / entry * 100;
  if (stopDistancePct > POSITION_RULES.maxStopDistancePct) return blocked(`จุดตัดขาดทุนห่างราคาซื้อ ${stopDistancePct.toFixed(1)}% (เกิน ${POSITION_RULES.maxStopDistancePct}%) — โซนกว้างหรือผันผวนเกินกว่าจะวางแผนแบบนี้`);

  const capitalUsd = capitalThb / usdThbRate;
  const riskBudgetUsd = capitalUsd * riskPercent / 100;
  const sharesByRisk = Math.floor(riskBudgetUsd / perShareRisk);
  const sharesByAllocation = Math.floor(capitalUsd * allocation / 100 / entry);
  const shares = Math.min(sharesByRisk, sharesByAllocation);
  if (shares < 1) return blocked(`เงินทุนไม่พอซื้อ 1 หุ้นภายใต้ความเสี่ยง ${riskPercent}% และเพดาน ${allocation}% ของพอร์ต`);

  const gapPrice = Math.max(0, stop - atr);
  const target = input.target !== null && Number.isFinite(input.target) && input.target > entry ? input.target : null;
  const rewardRisk = target === null ? null : (target - entry) / perShareRisk;
  const warnings: string[] = [];
  if (target === null) warnings.push("ไม่มีแนวต้านเหนือราคาซื้อให้ประเมินผลตอบแทน");
  else if (rewardRisk! < POSITION_RULES.minRewardRisk) warnings.push(`ผลตอบแทนถึงแนวต้านแรกได้ ${rewardRisk!.toFixed(2)} เท่าของความเสี่ยง ต่ำกว่า ${POSITION_RULES.minRewardRisk} เท่า — ไม่คุ้มเสี่ยง`);
  if (perShareRisk < atr * 0.5) warnings.push("จุดตัดใกล้ราคาซื้อน้อยกว่าครึ่ง ATR — การแกว่งปกติอาจชนจุดตัดง่าย");
  warnings.push("ราคาอาจเปิดกระโดดข้ามจุดตัด (เช่นหลังประกาศงบหรือข่าว) จนเสียมากกว่าแผน — ดูตัวเลขกรณีราคากระโดดด้านล่าง");

  return {
    status: "ready", capitalUsd: round(capitalUsd), entry: round(entry, 4), stop: round(stop, 4), target: target === null ? null : round(target, 4),
    riskBudgetUsd: round(riskBudgetUsd), riskBudgetThb: round(riskBudgetUsd * usdThbRate),
    perShareRisk: round(perShareRisk, 4), stopDistancePct: round(stopDistancePct),
    sharesByRisk, sharesByAllocation, shares, limitedBy: sharesByRisk <= sharesByAllocation ? "RISK" : "ALLOCATION",
    positionUsd: round(shares * entry), positionThb: round(shares * entry * usdThbRate), positionPctOfCapital: round(shares * entry / capitalUsd * 100),
    lossAtStopUsd: round(shares * perShareRisk), lossAtStopThb: round(shares * perShareRisk * usdThbRate),
    gapLossUsd: round(shares * (entry - gapPrice)), gapLossThb: round(shares * (entry - gapPrice) * usdThbRate), gapPrice: round(gapPrice, 4),
    gainAtTargetUsd: target === null ? null : round(shares * (target - entry)), rewardRisk: rewardRisk === null ? null : round(rewardRisk),
    warnings,
  };
}

/** Plan levels for a support zone: buy near the top edge, stop a quarter ATR under the bottom edge. */
export function zonePlanLevels(zone: { low: number; high: number }, atr: number, resistances: { low: number }[], currentPrice: number) {
  const entry = Math.min(zone.high, currentPrice);
  const stop = zone.low - atr * 0.25;
  const target = resistances.map((item) => item.low).filter((value) => value > entry).sort((a, b) => a - b)[0] ?? null;
  return { entry, stop, target };
}
