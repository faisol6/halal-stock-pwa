import type { Alert } from "./alerts.ts";
import type { CalendarEvent } from "./event-calendar.ts";

/** The "what needs my attention today" summary at the top of the Today tab, in plain Thai. */
export type BriefTone = "bad" | "warn" | "good" | "info";
export interface BriefItem { id: string; tone: BriefTone; text: string; ticker: string | null; target: "alerts" | "calendar" }
export interface TodayBrief { headline: string; items: BriefItem[]; more: number; ready: boolean }

const ORDER: Record<BriefTone, number> = { bad: 0, warn: 1, good: 2, info: 3 };
const MAX_ITEMS = 6;
const when = (days: number) => (days <= 0 ? "วันนี้" : days === 1 ? "พรุ่งนี้" : `อีก ${days} วัน`);

export function buildTodayBrief(alerts: Alert[] | null, events: CalendarEvent[] | null): TodayBrief {
  const items: BriefItem[] = [];
  for (const a of alerts ?? []) {
    const tone: BriefTone | null = a.type === "STOP_BROKEN" ? "bad" : a.type === "NEAR_STOP" ? "warn" : a.type === "IN_ZONE" || a.type === "CHECKLIST_PASS" ? "good" : a.type === "NEAR_ZONE" ? "info" : null;
    if (tone) items.push({ id: a.id, tone, text: a.title, ticker: a.ticker, target: "alerts" });
  }
  for (const e of events ?? []) {
    if (e.kind === "EARNINGS" && e.estimated && e.daysUntil > 0) continue; // a guessed window is not a date to act on
    const soon = e.kind === "EARNINGS" ? (e.held ? e.daysUntil <= 7 : e.daysUntil <= 2) : e.daysUntil <= 10;
    if (!soon) continue;
    const tone: BriefTone = e.kind === "EARNINGS" && e.held && e.daysUntil <= 3 ? "warn" : "info";
    const label = e.kind === "EARNINGS" ? `${e.ticker} ประกาศงบ${e.held ? " (ถืออยู่)" : ""}` : e.kind === "FED" ? "Fed ประกาศดอกเบี้ย" : e.kind === "CPI" ? "ตัวเลขเงินเฟ้อ CPI" : "ตัวเลขการจ้างงาน";
    items.push({ id: e.id, tone, text: `${label} ${e.estimated ? "≈ " : ""}${when(e.daysUntil)}`, ticker: e.ticker, target: "calendar" });
  }
  items.sort((a, b) => ORDER[a.tone] - ORDER[b.tone]);
  const urgent = items.filter((i) => i.tone !== "info").length;
  const ready = alerts !== null || events !== null;
  const headline = !ready ? "กำลังตรวจพอร์ต Watchlist และปฏิทิน…"
    : urgent ? `วันนี้มี ${urgent} เรื่องต้องดู`
      : items.length ? "ไม่มีเรื่องเร่งด่วน · มีเรื่องที่ควรรู้" : "วันนี้ไม่มีเรื่องเร่งด่วน";
  return { headline, items: items.slice(0, MAX_ITEMS), more: Math.max(0, items.length - MAX_ITEMS), ready };
}
