import type { ZoneStatus } from "./zone-assessment.ts";

/**
 * Price alerts from data the checklist already has. They are reminders to look, not orders:
 * prices are delayed and checks only run while the page is open.
 */
export type AlertType = "STOP_BROKEN" | "NEAR_STOP" | "IN_ZONE" | "NEAR_ZONE" | "CHECKLIST_PASS";
export type AlertLevel = "bad" | "warn" | "info" | "good";
export interface Alert { id: string; ticker: string; type: AlertType; level: AlertLevel; title: string; detail: string }
export interface AlertInput {
  ticker: string;
  price: number | null;
  priceTime: string | null;
  stop: number | null;
  zones: { index: number; low: number; high: number; distancePct: number }[];
  overall: ZoneStatus | null;
}

export const ALERT_RULES = { nearPct: 2, maxZoneDistancePct: 20 } as const;
const money = (v: number) => `$${v.toFixed(v < 1 ? 4 : 2)}`;
const STATUS_TEXT: Record<ZoneStatus, string> = { STUDY_ONLY: "ยังไม่ซื้อ (ศึกษาเท่านั้น)", WAIT_CONFIRMATION: "รอยืนยัน", PLAN_ELIGIBLE: "ผ่านเช็กลิสต์" };

/** Ids include the day so the same condition alerts again on a later day, but not every 5 minutes. */
export function computeAlerts(input: AlertInput, day: string): Alert[] {
  const { ticker, price, stop } = input;
  if (price === null || !(price > 0)) return [];
  const alerts: Alert[] = [];
  const make = (type: AlertType, level: AlertLevel, title: string, detail: string, extra = "") => alerts.push({ id: `${day}:${ticker}:${type}${extra}`, ticker, type, level, title, detail });
  const near = 1 + ALERT_RULES.nearPct / 100;
  if (stop !== null && stop > 0) {
    if (price <= stop) make("STOP_BROKEN", "bad", `${ticker} หลุดจุดตัดขาดทุน`, `ราคา ${money(price)} ต่ำกว่าจุดตัดที่ตั้งไว้ ${money(stop)} — ทบทวนตามแผนที่วางไว้`);
    else if (price <= stop * near) make("NEAR_STOP", "warn", `${ticker} ใกล้จุดตัดขาดทุน`, `ราคา ${money(price)} ห่างจุดตัด ${money(stop)} อีก ${((price / stop - 1) * 100).toFixed(1)}%`);
  }
  const status = input.overall ? ` · สถานะเช็กลิสต์ตอนนี้: ${STATUS_TEXT[input.overall]}` : "";
  for (const zone of input.zones.filter((z) => z.distancePct <= ALERT_RULES.maxZoneDistancePct)) {
    if (price >= zone.low && price <= zone.high) { make("IN_ZONE", "info", `${ticker} ราคาเข้าโซนรับ ${zone.index}`, `ราคา ${money(price)} อยู่ในโซน ${money(zone.low)}–${money(zone.high)} — รอดูว่าปิดกลับเหนือ ${money(zone.high)} ได้ไหม${status}`, `:${zone.index}`); break; }
    if (price > zone.high && zone.distancePct <= ALERT_RULES.nearPct) { make("NEAR_ZONE", "info", `${ticker} ใกล้โซนรับ ${zone.index}`, `ราคา ${money(price)} ห่างโซน ${zone.distancePct}% (โซน ${money(zone.low)}–${money(zone.high)})${status}`, `:${zone.index}`); break; }
  }
  if (input.overall === "PLAN_ELIGIBLE") make("CHECKLIST_PASS", "good", `${ticker} ผ่านเช็กลิสต์`, "ทุกเงื่อนไขของระบบผ่านแล้ว — ยังต้องคำนวณจำนวนหุ้นและตัดสินใจเอง");
  return alerts;
}

const ORDER: Record<AlertLevel, number> = { bad: 0, warn: 1, good: 2, info: 3 };
export const sortAlerts = (alerts: Alert[]) => [...alerts].sort((a, b) => ORDER[a.level] - ORDER[b.level] || a.ticker.localeCompare(b.ticker));
