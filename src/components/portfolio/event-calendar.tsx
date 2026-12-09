"use client";
import { useCallback, useEffect, useState } from "react";
import { CALENDAR_KIND, type CalendarEvent, type CalendarKind } from "../../lib/event-calendar";
import { useLocalData } from "./use-portfolio";

interface Response { events: CalendarEvent[]; generatedAt: string; missing: { fed: boolean; macro: boolean; earnings: string[] }; truncated: boolean }
type Filter = "ALL" | "EARNINGS" | "MACRO";
const KIND_TONE: Record<CalendarKind, string> = { FED: "bg-violet-400/20 text-violet-100", CPI: "bg-amber-300/20 text-amber-100", JOBS: "bg-sky-400/20 text-sky-100", EARNINGS: "bg-emerald-400/20 text-emerald-100" };
const DOT: Record<CalendarKind, string> = { FED: "bg-violet-400", CPI: "bg-amber-300", JOBS: "bg-sky-400", EARNINGS: "bg-emerald-400" };
const nyDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dayLabel = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
const thaiTime = (iso: string) => new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function countdown(event: CalendarEvent, now: number) {
  if (event.releaseAt) {
    const ms = Date.parse(event.releaseAt) - now;
    if (ms <= 0) return event.endDate && nyDay.format(new Date(now)) <= event.endDate ? "วันนี้" : "ผ่านแล้ว";
    if (ms < 2 * 86_400_000) { const h = Math.floor(ms / 3_600_000), m = Math.floor(ms % 3_600_000 / 60_000); return `อีก ${h} ชม. ${m} น.`; }
  }
  return event.daysUntil === 0 ? (event.estimated && event.kind === "EARNINGS" ? "อยู่ในช่วงคาด" : "วันนี้") : `${event.estimated ? "≈ " : ""}อีก ${event.daysUntil} วัน`;
}

async function fetchCalendar(tickersKey: string): Promise<Response> {
  const url = tickersKey ? `/api/live/calendar?${new URLSearchParams({ tickers: tickersKey })}` : "/api/live/calendar";
  const r = await fetch(url);
  const body = await r.json();
  if (!r.ok) throw new Error(body?.message ?? "โหลดไม่สำเร็จ");
  return body;
}
const message = (e: unknown) => e instanceof Error ? e.message : "โหลดไม่สำเร็จ";

/** Earnings, Fed and BLS dates for the browser Watchlist in one list with countdown. */
export function EventCalendar({ onSelect, onEventsChange }: { onSelect: (ticker: string) => void; onEventsChange?: (events: CalendarEvent[] | null) => void }) {
  const local = useLocalData();
  const tickersKey = local.watchlist.slice(0, 40).join(",");
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(async () => {
    setError(null);
    try { setData(await fetchCalendar(tickersKey)); } catch (e) { setError(message(e)); }
  }, [tickersKey]);

  useEffect(() => {
    let alive = true;
    fetchCalendar(tickersKey).then((d) => { if (alive) setData(d); }).catch((e) => { if (alive) setError(message(e)); });
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [tickersKey]);

  useEffect(() => { onEventsChange?.(data?.events ?? null); }, [data, onEventsChange]);
  if (error) return <p className="text-sm text-amber-300">{error} <button type="button" onClick={() => void load()} className="underline">ลองใหม่</button></p>;
  if (!data) return <p className="text-sm text-slate-400">กำลังรวมวันประกาศงบ ประชุม Fed และตัวเลขเศรษฐกิจ…</p>;

  const events = data.events.filter((e) => filter === "ALL" || (filter === "EARNINGS" ? e.kind === "EARNINGS" : e.kind !== "EARNINGS"));
  const today = nyDay.format(new Date(now));
  const week = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(today + "T12:00:00Z") + i * 86_400_000).toISOString().slice(0, 10));
  const onDay = (day: string) => data.events.filter((e) => e.date <= day && (e.endDate ?? e.date) >= day && !(e.kind === "EARNINGS" && e.estimated));
  const groups = [...new Set(events.map((e) => e.date))].map((date) => ({ date, items: events.filter((e) => e.date === date) }));
  const next = data.events.find((e) => e.impact === "HIGH" && !(e.kind === "EARNINGS" && e.estimated));
  const tabs: { key: Filter; label: string }[] = [{ key: "ALL", label: "ทั้งหมด" }, { key: "EARNINGS", label: "งบ Watchlist" }, { key: "MACRO", label: "Fed / เศรษฐกิจ" }];

  return <div className="space-y-4 text-sm">
    {next ? <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300/25 bg-amber-300/5 p-3">
      <span className="text-[11px] text-slate-400">เรื่องใหญ่ถัดไป</span>
      <span className="text-lg font-bold text-amber-200">{countdown(next, now)}</span>
      <span className="font-bold text-white">{next.title}</span>
      {next.releaseAt ? <span className="text-xs text-slate-400">({thaiTime(next.releaseAt)} เวลาไทย)</span> : null}
    </div> : null}

    <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
      {week.map((day) => {
        const items = onDay(day);
        return <div key={day} className={`rounded-lg border p-1.5 text-center sm:p-2 ${day === today ? "border-amber-300/50 bg-amber-300/5" : "border-white/8"}`}>
          <p className="text-[10px] text-slate-500">{new Date(day + "T12:00:00Z").toLocaleDateString("th-TH", { weekday: "short", timeZone: "UTC" })}</p>
          <p className="text-sm font-bold text-white sm:text-base">{Number(day.slice(8))}</p>
          <div className="mt-1 flex min-h-2 flex-wrap justify-center gap-0.5">{items.slice(0, 6).map((e) => <span key={e.id} title={e.title} className={`h-1.5 w-1.5 rounded-full ${DOT[e.kind]}`} />)}</div>
          <p className="mt-0.5 text-[9px] text-slate-500">{items.length ? `${items.length}` : "ว่าง"}</p>
        </div>;
      })}
    </div>

    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {tabs.map((tab) => <button key={tab.key} type="button" aria-pressed={filter === tab.key} onClick={() => setFilter(tab.key)} className={`rounded-lg px-2.5 py-1.5 ${filter === tab.key ? "bg-amber-300 font-bold text-slate-950" : "border border-white/10 text-slate-400"}`}>{tab.label}</button>)}
      <span className="ml-auto flex gap-2 text-[10px] text-slate-500">{(Object.keys(DOT) as CalendarKind[]).map((k) => <span key={k} className="flex items-center gap-1"><span className={`h-1.5 w-1.5 rounded-full ${DOT[k]}`} />{CALENDAR_KIND[k]}</span>)}</span>
    </div>

    {groups.length ? <div className="space-y-3">{groups.map((group) => <div key={group.date}>
      <p className="mb-1 text-xs font-bold text-slate-300">{dayLabel(group.date)}</p>
      <div className="grid gap-2 md:grid-cols-2">{group.items.map((e) => <div key={e.id} className="rounded-lg border border-white/8 bg-white/[.02] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${KIND_TONE[e.kind]}`}>{CALENDAR_KIND[e.kind]}</span>
          {e.estimated ? <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">ประมาณการ</span> : null}
          <span className="ml-auto text-xs font-bold text-sky-200">{countdown(e, now)}</span>
        </div>
        <p className="mt-1 font-bold text-white">{e.ticker ? <button type="button" onClick={() => onSelect(e.ticker!)} className="hover:underline">{e.title}</button> : e.title}</p>
        <p className="text-[11px] leading-5 text-slate-400">{e.detail}{e.releaseAt ? ` · ${thaiTime(e.releaseAt)} เวลาไทย` : ""}</p>
      </div>)}</div>
    </div>)}</div> : <p className="text-slate-400">ไม่มีเหตุการณ์ใน 45 วันข้างหน้าตามตัวกรองนี้</p>}

    <div className="space-y-1 text-[10px] leading-4 text-slate-500">
      {data.missing.fed ? <p className="text-amber-300">ดึงปฏิทิน Fed ไม่ได้รอบนี้</p> : null}
      {data.missing.macro ? <p className="text-amber-300">ดึงข้อมูล BLS ไม่ได้รอบนี้ — ไม่มีวัน CPI/การจ้างงาน</p> : null}
      {data.missing.earnings.length ? <p>ไม่รู้วันงบ: {data.missing.earnings.join(", ")} (เช่น ETF หรือไม่มีประวัติใน SEC)</p> : null}
      {data.truncated ? <p>ดูวันงบได้ 40 ตัวแรกใน Watchlist</p> : null}
      <p>วันประชุม Fed จากปฏิทินทางการ · วัน CPI/การจ้างงานเป็นวันประมาณ · วันงบ “ประมาณการ” คิดจากรอบเดียวกันปีก่อน ±7 วัน</p>
    </div>
  </div>;
}
