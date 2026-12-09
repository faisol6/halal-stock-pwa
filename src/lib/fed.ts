import type { OhlcvBar } from "../types/market.ts";

/**
 * Federal Reserve (FOMC) data from official federalreserve.gov pages only:
 * the meeting calendar and each meeting's policy statement. Nothing here predicts
 * what the Fed will do or what the market has "priced in" — that needs market-implied
 * probabilities this system does not have.
 */
export interface FomcMeeting { start: string; end: string; sep: boolean; statementId: string | null }
export type FedAction = "HOLD" | "RAISE" | "CUT";
export interface FedDecision {
  date: string; action: FedAction; lower: number; upper: number; changeBp: number;
  votesFor: number | null; votesAgainst: number | null;
  dissents: { preferred: "RAISE" | "CUT" | "HOLD"; text: string }[];
  url: string;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const SHORT = MONTHS.map((m) => m.slice(0, 3));
const pad = (n: number) => String(n).padStart(2, "0");
const monthIndex = (text: string) => { const t = text.trim().toLowerCase(); const i = MONTHS.indexOf(t); return i >= 0 ? i : SHORT.indexOf(t.slice(0, 3)); };

/** Parse the official FOMC calendar page into meetings, with links to each meeting's statement. */
export function parseFomcCalendar(html: string): FomcMeeting[] {
  const meetings: FomcMeeting[] = [];
  const sections = html.split(/<h4>(?:<a[^>]*>)?\s*(\d{4}) FOMC Meetings\s*(?:<\/a>)?<\/h4>/);
  for (let s = 1; s < sections.length; s += 2) {
    const year = Number(sections[s]);
    const rows = sections[s + 1].split(/class="[^"]*fomc-meeting__month[^"]*"/).slice(1);
    for (const row of rows) {
      const month = row.match(/<strong>([^<]+)<\/strong>/)?.[1];
      const dateText = row.match(/fomc-meeting__date[^"]*"[^>]*>([^<]+)</)?.[1];
      if (!month || !dateText) continue;
      const months = month.split("/").map(monthIndex);
      const days = dateText.replace(/[^0-9-]/g, "").split("-").filter(Boolean).map(Number);
      if (months.some((m) => m < 0) || !days.length || /unscheduled|notation/i.test(dateText + row.slice(0, 200))) continue;
      const startMonth = months[0], endMonth = months[months.length - 1];
      const endYear = endMonth < startMonth ? year + 1 : year;
      const start = `${year}-${pad(startMonth + 1)}-${pad(days[0])}`;
      const end = `${endYear}-${pad(endMonth + 1)}-${pad(days[days.length - 1])}`;
      const statementId = row.match(/\/newsevents\/pressreleases\/(monetary\d{8}a)\.htm/)?.[1] ?? null;
      meetings.push({ start, end, sep: dateText.includes("*"), statementId });
    }
  }
  return [...new Map(meetings.map((m) => [m.start, m])).values()].sort((a, b) => a.start.localeCompare(b.start));
}

/** "3-3/4" → 3.75, "1/4" → 0.25, "4" → 4. */
export function parseFraction(text: string): number | null {
  const m = text.trim().match(/^(?:(\d+)(?:-(\d+)\/(\d+))?|(\d+)\/(\d+))$/);
  if (!m) return null;
  if (m[4]) return Number(m[4]) / Number(m[5]);
  return Number(m[1]) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
}

// Statements use non-breaking hyphens inside numbers ("4‑1/4"); normalize them before parsing.
const plain = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ")
  .replace(/&#8209;|&#8208;|[‐‑]/g, "-").replace(/&#8211;|&ndash;/g, "–").replace(/\s+/g, " ");

/** Read the decision, range, vote and dissents from one FOMC statement page. */
export function parseFomcStatement(html: string, statementId: string): FedDecision | null {
  const text = plain(html);
  const date = statementId.match(/monetary(\d{4})(\d{2})(\d{2})a/);
  const decision = text.match(/(?:The )?Committee decided to (maintain|raise|lower) the target range for the federal funds rate (?:by ([\d/-]+) (?:percentage point|basis points?) )?(?:at|to) ([\d/-]+) to ([\d/-]+) percent/i);
  if (!date || !decision) return null;
  const lower = parseFraction(decision[3]), upper = parseFraction(decision[4]);
  if (lower === null || upper === null || upper < lower) return null;
  const action: FedAction = decision[1].toLowerCase() === "maintain" ? "HOLD" : decision[1].toLowerCase() === "raise" ? "RAISE" : "CUT";
  const step = decision[2] ? parseFraction(decision[2]) : null;
  const changeBp = action === "HOLD" ? 0 : Math.round((step ?? 0) * 100) * (action === "CUT" ? -1 : 1);
  const vote = text.match(/by an? (\d+)\s*[–-]\s*(\d+) vote/);
  // One clause can name several dissenters ("A and B, who preferred …"): one entry per person.
  const dissents = [...text.matchAll(/([A-Z][A-Za-z.'\s-]{2,80}?), who preferred ([^.;]*)/g)].flatMap((m) => {
    const preferred = /raise/i.test(m[2]) ? "RAISE" as const : /lower/i.test(m[2]) ? "CUT" as const : "HOLD" as const;
    const names = m[1].replace(/^.*\b(?:were|was)\s+/, "").split(/\s*,\s*|\s+and\s+/).map((name) => name.trim()).filter((name) => /^[A-Z]/.test(name) && name.length > 2);
    return names.map((name) => ({ preferred, text: `${name}: preferred ${m[2].trim()}` }));
  });
  return { date: `${date[1]}-${date[2]}-${date[3]}`, action, lower, upper, changeBp, votesFor: vote ? Number(vote[1]) : null, votesAgainst: vote ? Number(vote[2]) : dissents.length || null, dissents, url: `https://www.federalreserve.gov/newsevents/pressreleases/${statementId}.htm` };
}

export type FedLevel = "TODAY" | "IMMINENT" | "SOON" | "CLEAR" | "UNKNOWN";
export interface FedOutlook {
  current: { lower: number; upper: number; since: string } | null;
  last: FedDecision | null;
  next: { start: string; end: string; sep: boolean; daysUntil: number } | null;
  /** The next few meetings from the official calendar (for the event calendar). */
  upcoming: { start: string; end: string; sep: boolean }[];
  level: FedLevel;
  message: string;
  trend: { label: string; cuts12m: number; hikes12m: number; holdsInRow: number; netChange12mBp: number };
  pressure: string | null;
  decisions: FedDecision[];
}

const DAY = 86_400_000;
const nyDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const pct = (v: number) => `${v.toFixed(2)}%`;
const thaiDate = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** "8–9 ธ.ค. 2569", or both dates in full when a meeting crosses months. */
export function meetingDates(start: string, end: string) {
  if (start === end) return thaiDate(start);
  return start.slice(0, 7) === end.slice(0, 7) ? `${Number(start.slice(8))}–${thaiDate(end)}` : `${thaiDate(start)} – ${thaiDate(end)}`;
}

export function buildFedOutlook(meetings: FomcMeeting[], decisions: FedDecision[], now: Date): FedOutlook {
  const today = nyDay.format(now);
  const sorted = [...decisions].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted.at(-1) ?? null;
  // The rate has been at its current range since the first decision of the latest unchanged streak.
  let sinceIndex = sorted.length - 1;
  while (sinceIndex > 0 && sorted[sinceIndex - 1].lower === last!.lower && sorted[sinceIndex - 1].upper === last!.upper) sinceIndex--;
  const current = last ? { lower: last.lower, upper: last.upper, since: sorted[sinceIndex].date } : null;
  const upcoming = meetings.find((m) => m.end >= today) ?? null;
  const daysUntil = upcoming ? Math.round((Date.parse(upcoming.end + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / DAY) : null;
  const next = upcoming && daysUntil !== null ? { start: upcoming.start, end: upcoming.end, sep: upcoming.sep, daysUntil } : null;

  const yearAgo = new Date(Date.parse(today + "T12:00:00Z") - 365 * DAY).toISOString().slice(0, 10);
  const recent = sorted.filter((d) => d.date > yearAgo);
  const cuts12m = recent.filter((d) => d.action === "CUT").length, hikes12m = recent.filter((d) => d.action === "RAISE").length;
  const netChange12mBp = recent.reduce((sum, d) => sum + d.changeBp, 0);
  let holdsInRow = 0;
  for (const d of [...sorted].reverse()) { if (d.action !== "HOLD") break; holdsInRow++; }
  // Describe the direction of the most recent change, and whether it reversed the one before it.
  const changes = sorted.filter((d) => d.action !== "HOLD");
  const lastMove = changes.at(-1), previousMove = changes.at(-2);
  const move = (a: FedAction) => (a === "RAISE" ? "ขึ้นดอกเบี้ย" : "ลดดอกเบี้ย");
  const after = holdsInRow ? ` · คงไว้ ${holdsInRow} ครั้งหลังจากนั้น` : "";
  const label = !sorted.length ? "ไม่มีข้อมูล"
    : !lastMove ? `คงดอกเบี้ยต่อเนื่อง ${holdsInRow} ครั้ง`
      : previousMove && previousMove.action !== lastMove.action ? `เปลี่ยนทิศเป็น${move(lastMove.action)} (${thaiDate(lastMove.date)}) หลังจาก${move(previousMove.action)}มาก่อนหน้า${after}`
        : `อยู่ในรอบ${move(lastMove.action)} — ล่าสุด ${thaiDate(lastMove.date)}${after}`;
  const want = { RAISE: 0, CUT: 0, HOLD: 0 };
  for (const d of last?.dissents ?? []) want[d.preferred]++;
  const pressure = last && (want.RAISE || want.CUT)
    ? `ประชุมล่าสุดมีกรรมการโหวตค้าน: ${want.RAISE ? `${want.RAISE} คนอยากขึ้นดอกเบี้ย` : ""}${want.RAISE && want.CUT ? " · " : ""}${want.CUT ? `${want.CUT} คนอยากลดดอกเบี้ย` : ""} — บอกว่าในคณะกรรมการยังเห็นไม่ตรงกัน`
    : null;

  let level: FedLevel = "UNKNOWN", message = "ไม่พบวันประชุม Fed ครั้งถัดไปในปฏิทินที่ดึงได้";
  if (next) {
    const when = `${meetingDates(next.start, next.end)}${next.sep ? " (มีประกาศคาดการณ์เศรษฐกิจ)" : ""}`;
    if (next.daysUntil <= 0 || today >= next.start) { level = "TODAY"; message = `วันนี้มีประชุม Fed (${when}) — ประกาศผลราว 14:00 เวลานิวยอร์ก (ราว 02:00 เวลาไทย) ราคามักแกว่งแรงช่วงประกาศ`; }
    else if (next.daysUntil <= 3) { level = "IMMINENT"; message = `ประชุม Fed ${when} อีก ${next.daysUntil} วัน — ราคามักแกว่งแรงวันประกาศ ถ้าจะเปิดสถานะใหม่ควรรอผ่านไปก่อนหรือลดจำนวนหุ้น`; }
    else if (next.daysUntil <= 10) { level = "SOON"; message = `ประชุม Fed ${when} อีก ${next.daysUntil} วัน — เตรียมรับความผันผวน`; }
    else { level = "CLEAR"; message = `ประชุม Fed ครั้งถัดไป ${when} อีก ${next.daysUntil} วัน`; }
  }
  const upcomingMeetings = meetings.filter((m) => m.end >= today).slice(0, 4).map((m) => ({ start: m.start, end: m.end, sep: m.sep }));
  return { current, last, next, upcoming: upcomingMeetings, level, message, trend: { label, cuts12m, hikes12m, holdsInRow, netChange12mBp }, pressure, decisions: sorted };
}

export interface ReactionStats {
  symbol: string; samples: number; up: number; down: number;
  avgMovePct: number; avgAbsMovePct: number; normalAbsMovePct: number; maxAbsMovePct: number; avgWeekAfterPct: number | null;
  byAction: { action: FedAction; samples: number; avgMovePct: number }[];
  rows: { date: string; action: FedAction; movePct: number; weekAfterPct: number | null }[];
}

/** How a price series moved on past announcement days (close vs prior close), compared with an ordinary day. */
export function fedReactionStats(symbol: string, bars: OhlcvBar[], decisions: FedDecision[]): ReactionStats | null {
  if (bars.length < 30) return null;
  const dates = bars.map((bar) => nyDay.format(new Date(bar.date)));
  const round = (v: number) => Number(v.toFixed(2));
  const rows = decisions.flatMap((d) => {
    const i = dates.indexOf(d.date);
    if (i <= 0) return [];
    const movePct = (bars[i].close / bars[i - 1].close - 1) * 100;
    const weekAfterPct = i + 5 < bars.length ? (bars[i + 5].close / bars[i].close - 1) * 100 : null;
    return [{ date: d.date, action: d.action, movePct: round(movePct), weekAfterPct: weekAfterPct === null ? null : round(weekAfterPct) }];
  });
  if (!rows.length) return null;
  const allMoves = bars.slice(1).map((bar, i) => Math.abs(bar.close / bars[i].close - 1) * 100);
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const weeks = rows.flatMap((r) => (r.weekAfterPct === null ? [] : [r.weekAfterPct]));
  const byAction = (["HOLD", "CUT", "RAISE"] as const).flatMap((action) => { const list = rows.filter((r) => r.action === action); return list.length ? [{ action, samples: list.length, avgMovePct: round(mean(list.map((r) => r.movePct))) }] : []; });
  return { symbol, samples: rows.length, up: rows.filter((r) => r.movePct > 0).length, down: rows.filter((r) => r.movePct < 0).length,
    avgMovePct: round(mean(rows.map((r) => r.movePct))), avgAbsMovePct: round(mean(rows.map((r) => Math.abs(r.movePct)))), normalAbsMovePct: round(mean(allMoves)), maxAbsMovePct: round(Math.max(...rows.map((r) => Math.abs(r.movePct)))),
    avgWeekAfterPct: weeks.length ? round(mean(weeks)) : null, byAction, rows: rows.reverse() };
}

export const formatRange = (lower: number, upper: number) => `${pct(lower)}–${pct(upper)}`;
