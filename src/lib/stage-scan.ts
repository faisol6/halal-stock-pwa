import { buildPriceZones } from "./price-zones.ts";
import { analyzeStage } from "./stage-analysis.ts";
import type { OhlcvBar } from "../types/market.ts";

/**
 * A light first pass for finding Stage 2 stocks pulling back toward a support zone.
 * It uses only daily bars; news, earnings, Fed and Halal are checked on the stock page.
 */
export const STAGE_SCAN_RULES = { minDollarVolume: 5_000_000, minPrice: 3, nearZonePct: 8, zoneWindowDays: 365 } as const;

export type StageScanStatus = "CANDIDATE" | "STAGE2_FAR" | "NOT_STAGE2" | "ILLIQUID" | "INSUFFICIENT";
export interface StageScanRow {
  ticker: string;
  status: StageScanStatus;
  note: string;
  price: number | null;
  stage: { label: string; stage: number | null; confirmed: boolean; posture: string; ma30: number; distanceFromMaPct: number; fromHighPct: number } | null;
  zone: { low: number; high: number; touches: number; distancePct: number } | null;
  dollarVolume20d: number | null;
  lastDate: string | null;
  checkedAt: string;
}

const round = (v: number, d = 2) => Number(v.toFixed(d));

export function evaluateStageCandidate(ticker: string, bars: OhlcvBar[], now: Date): StageScanRow {
  const base = { ticker, price: null, stage: null, zone: null, dollarVolume20d: null, lastDate: bars.at(-1)?.date ?? null, checkedAt: now.toISOString() };
  const last = bars.at(-1);
  if (!last || bars.length < 60) return { ...base, status: "INSUFFICIENT", note: "กราฟย้อนหลังไม่พอ" };
  const recent = bars.slice(-20);
  const dollarVolume20d = recent.reduce((sum, b) => sum + b.close * b.volume, 0) / recent.length;
  const price = last.close;
  const filled = { ...base, price, dollarVolume20d: round(dollarVolume20d, 0) };
  if (price < STAGE_SCAN_RULES.minPrice || dollarVolume20d < STAGE_SCAN_RULES.minDollarVolume) return { ...filled, status: "ILLIQUID", note: "ราคาต่ำหรือซื้อขายน้อยเกินไป — ข้าม" };
  const stage = analyzeStage(bars, now);
  if (stage.status !== "ready") return { ...filled, status: "INSUFFICIENT", note: stage.reason };
  const stageInfo = { label: stage.label, stage: stage.stage, confirmed: stage.confirmed, posture: stage.posture, ma30: round(stage.ma30), distanceFromMaPct: round(stage.distanceFromMaPct), fromHighPct: round(stage.fromHighPct) };
  if (stage.label !== "STAGE_2" || stage.posture === "BLOCK") return { ...filled, stage: stageInfo, status: "NOT_STAGE2", note: stage.label === "STAGE_2" ? "Stage 2 แต่ยังมีเงื่อนไขห้ามซื้อ" : `ตอนนี้ ${stage.label.replace("_", " ")}` };
  const since = now.getTime() - STAGE_SCAN_RULES.zoneWindowDays * 86_400_000;
  const zones = buildPriceZones(bars.filter((b) => Date.parse(b.date) >= since), price);
  const support = zones.status === "ready" ? zones.supports.find((z) => z.high <= price * 1.0001 || (price >= z.low && price <= z.high)) ?? null : null;
  if (!support) return { ...filled, stage: stageInfo, status: "STAGE2_FAR", note: "Stage 2 แต่ยังหาโซนรับที่ชัดไม่ได้" };
  const distancePct = round(Math.max(0, (price - support.high) / price * 100));
  const zone = { low: support.low, high: support.high, touches: support.touches, distancePct };
  if (distancePct > STAGE_SCAN_RULES.nearZonePct) return { ...filled, stage: stageInfo, zone, status: "STAGE2_FAR", note: `Stage 2 แต่ห่างโซนรับ ${distancePct}% — รอย่อ` };
  return { ...filled, stage: stageInfo, zone, status: "CANDIDATE", note: distancePct === 0 ? "Stage 2 และราคาอยู่ในโซนรับ" : `Stage 2 และห่างโซนรับ ${distancePct}%` };
}

/** Confirmed Stage 2 first, then the closest to its zone, then the most traded. */
export function rankCandidates(rows: StageScanRow[]) {
  return rows.filter((r) => r.status === "CANDIDATE").sort((a, b) =>
    Number(b.stage?.confirmed) - Number(a.stage?.confirmed) || (a.zone?.distancePct ?? 99) - (b.zone?.distancePct ?? 99) || (b.dollarVolume20d ?? 0) - (a.dollarVolume20d ?? 0));
}
