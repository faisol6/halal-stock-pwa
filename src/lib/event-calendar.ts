/**
 * One calendar for the events that move US stocks: FOMC meetings, CPI and jobs releases,
 * and earnings of the stocks you watch or hold. Estimated dates are always labelled.
 */
export type CalendarKind = "FED" | "CPI" | "JOBS" | "EARNINGS";
export interface CalendarEvent {
  id: string;
  kind: CalendarKind;
  /** First day of the event (YYYY-MM-DD, New York date). */
  date: string;
  /** Last day for windows (an estimated earnings window or a two-day meeting). */
  endDate: string | null;
  /** When the number or decision comes out, as an ISO instant, if the time is known. */
  releaseAt: string | null;
  title: string;
  detail: string;
  ticker: string | null;
  held: boolean;
  estimated: boolean;
  daysUntil: number;
  impact: "HIGH" | "MEDIUM";
}

export interface CalendarInput {
  now: Date;
  horizonDays?: number;
  fed: { start: string; end: string; sep: boolean }[];
  macro: { kind: "JOBS" | "CPI"; name: string; date: string }[];
  earnings: { ticker: string; held: boolean; status: "SCHEDULED" | "ESTIMATED"; date: string; windowStart: string | null; windowEnd: string | null }[];
}

const DAY = 86_400_000;
const nyDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dayMs = (date: string) => Date.parse(date + "T12:00:00Z");

/** A New York wall-clock time on a date, as a UTC ISO instant (handles daylight saving). */
export function nyTimeToIso(date: string, hour: number, minute = 0) {
  const guess = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), hour, minute);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const nyHour = Number(parts.find((p) => p.type === "hour")!.value) % 24, nyMinute = Number(parts.find((p) => p.type === "minute")!.value);
  const offsetMinutes = (nyHour * 60 + nyMinute) - (hour * 60 + minute);
  const adjust = offsetMinutes > 720 ? offsetMinutes - 1440 : offsetMinutes < -720 ? offsetMinutes + 1440 : offsetMinutes;
  return new Date(guess - adjust * 60_000).toISOString();
}

export function buildCalendar(input: CalendarInput): CalendarEvent[] {
  const today = nyDay.format(input.now);
  const horizon = input.horizonDays ?? 45;
  const until = (date: string) => Math.round((dayMs(date) - dayMs(today)) / DAY);
  const events: CalendarEvent[] = [];
  for (const m of input.fed) {
    events.push({ id: `fed-${m.end}`, kind: "FED", date: m.start, endDate: m.end !== m.start ? m.end : null, releaseAt: nyTimeToIso(m.end, 14),
      title: "ประชุม Fed (FOMC) ประกาศดอกเบี้ย", detail: `ประกาศผลวันสุดท้าย 14:00 นิวยอร์ก${m.sep ? " · มีประกาศคาดการณ์เศรษฐกิจและ dot plot" : ""}`,
      ticker: null, held: false, estimated: false, daysUntil: until(m.end), impact: "HIGH" });
  }
  for (const r of input.macro) {
    events.push({ id: `${r.kind}-${r.date}`, kind: r.kind, date: r.date, endDate: null, releaseAt: nyTimeToIso(r.date, 8, 30),
      title: r.kind === "CPI" ? "เงินเฟ้อ CPI" : "การจ้างงาน (Non-farm payrolls)", detail: `${r.name} · 8:30 นิวยอร์ก · วันประมาณจากรอบปกติ ตรวจวันจริงที่ bls.gov/schedule`,
      ticker: null, held: false, estimated: true, daysUntil: until(r.date), impact: "HIGH" });
  }
  for (const e of input.earnings) {
    const estimated = e.status === "ESTIMATED";
    const start = estimated && e.windowStart ? e.windowStart : e.date;
    events.push({ id: `earn-${e.ticker}-${e.date}`, kind: "EARNINGS", date: start, endDate: estimated ? e.windowEnd : null, releaseAt: null,
      title: `${e.ticker} ประกาศงบ`, detail: estimated ? `ประมาณจากรอบปีก่อน ราว ${e.windowStart} ถึง ${e.windowEnd} · บริษัทยังไม่ประกาศวันจริง` : `วันที่บริษัทประกาศ ${e.date} · เวลา (ก่อนเปิด/หลังปิดตลาด) ตรวจที่เว็บนักลงทุนสัมพันธ์`,
      ticker: e.ticker, held: e.held, estimated, daysUntil: until(start), impact: e.held ? "HIGH" : "MEDIUM" });
  }
  return events
    .filter((e) => until(e.endDate ?? e.date) >= 0 && until(e.date) <= horizon)
    .map((e) => ({ ...e, daysUntil: Math.max(0, until(e.date)) }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.kind === "EARNINGS" ? 1 : 0) - (b.kind === "EARNINGS" ? 1 : 0) || (a.ticker ?? "").localeCompare(b.ticker ?? ""));
}

export const CALENDAR_KIND: Record<CalendarKind, string> = { FED: "Fed", CPI: "เงินเฟ้อ", JOBS: "การจ้างงาน", EARNINGS: "งบ" };
