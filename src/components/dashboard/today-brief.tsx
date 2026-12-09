import { buildTodayBrief, type BriefTone } from "../../lib/today-brief";
import type { Alert } from "../../lib/alerts";
import type { CalendarEvent } from "../../lib/event-calendar";

const TONE: Record<BriefTone, { dot: string; text: string }> = {
  bad: { dot: "bg-rose-400", text: "text-rose-100" },
  warn: { dot: "bg-amber-300", text: "text-amber-100" },
  good: { dot: "bg-emerald-400", text: "text-emerald-100" },
  info: { dot: "bg-slate-500", text: "text-slate-300" },
};

/** Top of the Today tab: one headline and up to six lines, each opening the stock or the panel behind it. */
export function TodayBriefCard({ alerts, events, onSelect }: { alerts: Alert[] | null; events: CalendarEvent[] | null; onSelect: (ticker: string) => void }) {
  const brief = buildTodayBrief(alerts, events);
  const urgent = brief.items.some((i) => i.tone === "bad" || i.tone === "warn");
  const jump = (target: string) => document.getElementById(`panel-${target}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return <section className={`rounded-2xl border p-5 ${urgent ? "border-amber-300/25 bg-amber-300/[.04]" : "border-white/[.07] bg-[#11151d]"}`}>
    <p className="text-xs text-slate-500">สรุปวันนี้</p>
    <h2 className="mt-0.5 text-xl font-bold text-white">{brief.headline}</h2>
    {brief.items.length ? <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
      {brief.items.map((item) => <li key={item.id}>
        <button type="button" onClick={() => (item.ticker && item.target === "alerts" ? onSelect(item.ticker) : jump(item.target))}
          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5">
          <span className={`h-2 w-2 shrink-0 rounded-full ${TONE[item.tone].dot}`} />
          <span className={TONE[item.tone].text}>{item.text}</span>
        </button>
      </li>)}
    </ul> : brief.ready ? <p className="mt-2 text-sm text-slate-400">ไม่มีหุ้นแตะจุดตัดหรือเข้าโซน และไม่มีข่าวแรงใน 10 วันข้างหน้า</p> : null}
    {brief.more ? <button type="button" onClick={() => jump("alerts")} className="mt-2 text-xs text-sky-300 hover:underline">และอีก {brief.more} เรื่อง →</button> : null}
  </section>;
}
