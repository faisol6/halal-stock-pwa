import { buildTodayBrief, type BriefTone } from "../../lib/today-brief";
import type { Alert } from "../../lib/alerts";
import type { CalendarEvent } from "../../lib/event-calendar";

const TONE: Record<BriefTone, { dot: string; text: string }> = {
  bad: { dot: "bg-rose-400", text: "text-rose-100" },
  warn: { dot: "bg-amber-300", text: "text-amber-100" },
  good: { dot: "bg-emerald-400", text: "text-emerald-100" },
  info: { dot: "bg-slate-500", text: "text-slate-300" },
};

export function TodayBriefCard({
  alerts,
  events,
  onSelect,
  onJumpCalendar,
}: {
  alerts: Alert[] | null;
  events: CalendarEvent[] | null;
  onSelect: (ticker: string) => void;
  onJumpCalendar?: () => void;
}) {
  const brief = buildTodayBrief(alerts, events);
  const urgent = brief.items.some((i) => i.tone === "bad");
  const jump = (target: string) => {
    if (target === "calendar" && onJumpCalendar) {
      onJumpCalendar();
      return;
    }
    document.getElementById(`panel-${target}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <section className={`rounded-2xl border px-4 py-3.5 ${urgent ? "border-rose-400/30 bg-[#0e131c]" : "border-white/[.08] bg-[#0e131c]"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-white">{brief.headline}</h2>
        <span className="text-[10px] text-slate-500">สรุปวันนี้</span>
      </div>
      {brief.items.length ? (
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {brief.items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => (item.ticker && item.target === "alerts" ? onSelect(item.ticker) : jump(item.target))}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover:bg-white/[.04]"
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONE[item.tone].dot}`} />
                <span className={TONE[item.tone].text}>{item.text}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : brief.ready ? (
        <p className="mt-1 text-xs text-slate-500">ไม่มีหุ้นแตะจุดตัดหรือเข้าโซน และไม่มีข่าวแรงใน 10 วันข้างหน้า</p>
      ) : null}
      {brief.more ? (
        <button type="button" onClick={() => jump("alerts")} className="mt-1.5 text-[11px] text-emerald-400 hover:underline">
          และอีก {brief.more} เรื่อง →
        </button>
      ) : null}
    </section>
  );
}
