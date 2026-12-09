/**
 * Next earnings date from official sources only:
 * 1. a date the company announced (Event Watch evidence from SEC/IR documents), else
 * 2. an estimate: the same quarter's report date last year + 1 year, from SEC 8-K Item 2.02 filings.
 * The estimate is labelled as such; companies can and do move their dates.
 */
export interface ScheduledEarnings { date: string; sourceUrl: string; evidence: string }
export type EarningsLevel = "IMMINENT" | "SOON" | "RECENT" | "CLEAR" | "UNKNOWN";
export interface EarningsOutlook {
  status: "SCHEDULED" | "ESTIMATED" | "UNKNOWN";
  level: EarningsLevel;
  nextDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  daysUntil: number | null;
  lastReport: string | null;
  daysSinceLast: number | null;
  method: string;
  sourceUrl: string | null;
  message: string;
}

export const EARNINGS_RULES = { imminentDays: 3, soonDays: 14, recentDays: 3, estimateWindowDays: 7 } as const;
const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (date: string) => Date.parse(date.slice(0, 10) + "T00:00:00Z");

/** 8-K filings that report results of operations (Item 2.02), newest first. */
export function extractEarningsReports(submissions: unknown): string[] {
  const recent = (submissions as { filings?: { recent?: { form?: unknown[]; filingDate?: unknown[]; items?: unknown[] } } })?.filings?.recent;
  if (!Array.isArray(recent?.form) || !Array.isArray(recent.filingDate) || !Array.isArray(recent.items)) return [];
  const dates = recent.form.flatMap((form, index) => {
    const date = recent.filingDate![index], items = recent.items![index];
    return form === "8-K" && typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof items === "string" && items.split(",").map((item) => item.trim()).includes("2.02") ? [date] : [];
  });
  return [...new Set(dates)].sort((a, b) => b.localeCompare(a));
}

function estimate(reports: string[], nowMs: number) {
  const past = reports.filter((date) => dayMs(date) <= nowMs);
  const last = past[0];
  if (!last) return null;
  // Find the report about one year before the last one, then take the report after it.
  const yearAgo = dayMs(last) - 365 * DAY;
  const ascending = [...past].sort();
  const anchorIndex = ascending.findIndex((date) => Math.abs(dayMs(date) - yearAgo) <= 30 * DAY);
  const following = anchorIndex >= 0 ? ascending[anchorIndex + 1] : undefined;
  if (following && dayMs(following) + 365 * DAY > dayMs(last)) {
    return { date: isoDay(dayMs(following) + 365 * DAY), method: `ประมาณจากงบไตรมาสเดียวกันปีก่อน (${following}) + 1 ปี` };
  }
  const intervals = ascending.slice(-5).flatMap((date, index, list) => (index ? [dayMs(date) - dayMs(list[index - 1])] : [])).filter((gap) => gap >= 60 * DAY && gap <= 120 * DAY).sort((a, b) => a - b);
  const gap = intervals.length ? intervals[Math.floor(intervals.length / 2)] : 91 * DAY;
  return { date: isoDay(dayMs(last) + gap), method: `ประมาณจากระยะห่างงบที่ผ่านมา (${Math.round(gap / DAY)} วัน)` };
}

export function buildEarningsOutlook(input: { reports: string[] | null; scheduled: ScheduledEarnings[]; now: Date }): EarningsOutlook {
  const nowMs = dayMs(input.now.toISOString());
  const reports = input.reports ?? [];
  const lastReport = reports.find((date) => dayMs(date) <= nowMs) ?? null;
  const daysSinceLast = lastReport ? Math.round((nowMs - dayMs(lastReport)) / DAY) : null;
  const upcoming = input.scheduled.filter((item) => dayMs(item.date) >= nowMs).sort((a, b) => a.date.localeCompare(b.date))[0];
  const guess = upcoming ? null : estimate(reports, nowMs);
  const nextDate = upcoming?.date.slice(0, 10) ?? guess?.date ?? null;
  const pad = upcoming ? 0 : EARNINGS_RULES.estimateWindowDays;
  const windowStart = nextDate ? isoDay(dayMs(nextDate) - pad * DAY) : null;
  const windowEnd = nextDate ? isoDay(dayMs(nextDate) + pad * DAY) : null;
  // Be conservative with estimates: count from the start of the window.
  const daysUntil = windowStart ? Math.max(0, Math.round((dayMs(windowStart) - nowMs) / DAY)) : null;
  const status = upcoming ? "SCHEDULED" : guess ? "ESTIMATED" : "UNKNOWN";
  const when = status === "SCHEDULED" ? `วันที่ ${nextDate} (บริษัทประกาศ)` : nextDate ? `ราว ${windowStart} ถึง ${windowEnd} (ประมาณการ)` : "";

  let level: EarningsLevel; let message: string;
  if (!nextDate && daysSinceLast === null) { level = "UNKNOWN"; message = input.reports === null ? "ดึงประวัติประกาศงบจาก SEC ไม่ได้ — ตรวจวันงบเองก่อนซื้อ" : "ไม่พบประวัติประกาศงบใน SEC — ตรวจวันงบเองก่อนซื้อ"; }
  else if (daysUntil !== null && daysUntil <= EARNINGS_RULES.imminentDays) { level = "IMMINENT"; message = `งบจะออกเร็ว ๆ นี้ ${when} — ราคามักกระโดดแรงจนข้ามจุดตัดขาดทุน ไม่ควรเปิดสถานะใหม่ก่อนงบ`; }
  else if (daysUntil !== null && daysUntil <= EARNINGS_RULES.soonDays) { level = "SOON"; message = `งบจะออกใน ${daysUntil} วัน ${when} — ถ้าซื้อต้องยอมรับความเสี่ยงราคากระโดด หรือลดจำนวนหุ้น`; }
  else if (daysSinceLast !== null && daysSinceLast <= EARNINGS_RULES.recentDays) { level = "RECENT"; message = `เพิ่งประกาศงบเมื่อ ${lastReport} — ราคายังอาจผันผวนจากการตีความงบ${nextDate ? ` · งบถัดไป ${when}` : ""}`; }
  else if (nextDate) { level = "CLEAR"; message = `งบถัดไป ${when} · อีกประมาณ ${daysUntil} วัน`; }
  else { level = "UNKNOWN"; message = "ประมาณวันงบถัดไปไม่ได้ — ตรวจเองก่อนซื้อ"; }

  return { status, level, nextDate, windowStart, windowEnd, daysUntil, lastReport, daysSinceLast,
    method: upcoming ? "จากเอกสารทางการที่ Event Watch บันทึกไว้" : guess?.method ?? "ไม่มีข้อมูลพอ", sourceUrl: upcoming?.sourceUrl ?? null, message };
}
