import type { PriceZonesResponse } from "../server/price-zones-service.ts";
import type { ZoneStatus } from "./zone-assessment.ts";
import type { StageResult } from "./stage-analysis.ts";

/** One row of the watchlist overview, built from the same checklist the stock page uses. */
export type Tone = "good" | "warn" | "bad" | "neutral";
export interface Light { label: string; tone: Tone }
export interface OverviewRow {
  ticker: string;
  price: number | null;
  overall: ZoneStatus | null;
  stage: Light; market: Light; news: Light; earnings: Light; halal: Light;
  nearestZone: { index: number; low: number; high: number; distancePct: number; held: boolean } | null;
  waitFor: string[];
}

export function stageLabel(stage: StageResult | null): string {
  if (!stage || stage.status !== "ready") return "ประเมินไม่ได้";
  if (stage.label === "TRANSITION") return `กำลังเปลี่ยน ${stage.transition?.from ?? "?"}→${stage.transition?.to ?? "?"}`;
  const names = { 1: "สร้างฐาน", 2: "ขาขึ้น", 3: "ทำยอด", 4: "ขาลง" } as const;
  return `Stage ${stage.stage} ${names[stage.stage!]}`;
}
const stageTone = (stage: StageResult | null): Tone => !stage || stage.status !== "ready" ? "warn" : stage.posture === "BLOCK" ? "bad" : stage.posture === "ALLOW" ? "good" : "warn";

export function summarizeLevels(ticker: string, r: PriceZonesResponse): OverviewRow {
  const news: Record<string, Light> = {
    NEGATIVE_EVENT: { label: "มีเหตุการณ์ลบ", tone: "bad" }, NEGATIVE_PRESSURE: { label: "เอียงลบ", tone: "warn" }, POSITIVE_EVENT: { label: "มีข่าวดี", tone: "good" },
    MIXED: { label: "ผสม", tone: "neutral" }, NO_CLEAR_SIGNAL: { label: "ประเมินไม่ได้", tone: "warn" }, NO_RECENT_NEWS: { label: "ไม่มีข่าว", tone: "neutral" }, UNAVAILABLE: { label: "ดึงไม่ได้", tone: "warn" },
  };
  const e = r.earnings;
  const earnings: Light = e.level === "IMMINENT" ? { label: "ออกเร็ว ๆ นี้", tone: "bad" } : e.level === "SOON" ? { label: `อีก ${e.daysUntil} วัน`, tone: "warn" }
    : e.level === "UNKNOWN" ? { label: "ไม่ทราบ", tone: "warn" } : e.level === "RECENT" ? { label: "เพิ่งออก", tone: "warn" } : { label: `~${e.daysUntil} วัน`, tone: "good" };
  const h = r.halal;
  const halal: Light = h.ready ? { label: h.manual && h.status === "PASS" && h.source.startsWith("ผลที่คุณ") ? "ผ่าน (ตรวจเอง)" : "ผ่าน", tone: "good" }
    : h.status === "FAIL" ? { label: "ไม่ผ่าน", tone: "bad" } : h.manual?.stale ? { label: "ต้องตรวจทาน", tone: "warn" } : { label: "ต้องตรวจเพิ่ม", tone: "warn" };
  const marketTone = stageTone(r.marketStage);
  const nearest = r.assessment?.zones.find((zone) => zone.distancePct >= 0) ?? r.assessment?.zones[0] ?? null;
  return {
    ticker, price: r.price ?? (r.zones.status === "ready" ? r.zones.referencePrice : null), overall: r.assessment?.overall ?? null,
    stage: { label: stageLabel(r.stage), tone: stageTone(r.stage) },
    market: { label: stageLabel(r.marketStage), tone: marketTone === "bad" ? "warn" : marketTone },
    news: news[r.news.status] ?? { label: r.news.status, tone: "neutral" }, earnings, halal,
    nearestZone: nearest ? { index: nearest.index, low: nearest.low, high: nearest.high, distancePct: nearest.distancePct, held: nearest.reaction === "HELD" } : null,
    waitFor: r.assessment?.waitFor ?? [],
  };
}

const RANK: Record<ZoneStatus, number> = { PLAN_ELIGIBLE: 0, WAIT_CONFIRMATION: 1, STUDY_ONLY: 2 };
/** Closest to "can plan" first: eligible, then fewest remaining conditions, then nearest zone. */
export function sortOverview(rows: OverviewRow[]) {
  return [...rows].sort((a, b) => (a.overall ? RANK[a.overall] : 3) - (b.overall ? RANK[b.overall] : 3)
    || a.waitFor.length - b.waitFor.length
    || (a.nearestZone?.distancePct ?? Infinity) - (b.nearestZone?.distancePct ?? Infinity)
    || a.ticker.localeCompare(b.ticker));
}
