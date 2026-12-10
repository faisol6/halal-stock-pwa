import type { DataStatus } from "../../types/data-source";
import { BrandLogo } from "../ui/brand-logo";
import { AUTO_REFRESH, PAUSE_TEXT } from "../../lib/auto-refresh";
import type { AutoRefreshState } from "./use-auto-refresh";

const HEALTH: Record<DataStatus, { label: string; dot: string; calm: boolean }> = {
  LIVE: { label: "ข้อมูลสด", dot: "bg-emerald-400", calm: true },
  DELAYED: { label: "ข้อมูลล่าช้าเล็กน้อย", dot: "bg-sky-400", calm: true },
  FRESH_CACHE: { label: "ข้อมูลล่าสุด (แคช)", dot: "bg-emerald-400", calm: true },
  STALE_CACHE: { label: "ข้อมูลเก่า", dot: "bg-amber-400", calm: false },
  MOCK_FALLBACK: { label: "ข้อมูลตัวอย่าง (ไม่ใช่ของจริง)", dot: "bg-orange-400", calm: false },
  CONFIGURATION_REQUIRED: { label: "ต้องตั้งค่าแหล่งข้อมูล", dot: "bg-violet-400", calm: false },
  UNAVAILABLE: { label: "ดึงข้อมูลไม่ได้", dot: "bg-rose-400", calm: false },
};

/** One slim row: brand on the left, NY date, data status and refresh on the right. */
const clock = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function TerminalHeader({ status, refreshing, onRefresh, autoRefresh }: { status: DataStatus; refreshing: boolean; onRefresh: () => void; autoRefresh?: AutoRefreshState }) {
  const health = HEALTH[status] ?? HEALTH.UNAVAILABLE;
  return (
    <header className="flex flex-col gap-2 py-1 lg:flex-row lg:items-center lg:gap-3">
      <div className="flex items-center gap-2.5">
        <BrandLogo size={32} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-bold tracking-tight text-white sm:text-lg">Halal Stock Terminal</h1>
          <p className="truncate text-[11px] text-slate-500">วิเคราะห์หุ้นสหรัฐฯ Halal &amp; Watchlist · เพื่อการศึกษาเท่านั้น</p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="shrink-0 whitespace-nowrap rounded-full border border-white/10 bg-[#0e131c] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-400/35 hover:text-white disabled:opacity-50 lg:hidden"
        >
          {refreshing ? "อัปเดต…" : "↻ อัปเดต"}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] lg:ml-auto">
        <span suppressHydrationWarning className="text-slate-500">
          {new Date().toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "America/New_York" })} (NY)
        </span>
        <span className="text-slate-700">·</span>
        <span
          title="สถานะข้อมูลแย่ที่สุดในทุกแผง"
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 ${health.calm ? "bg-white/[.04] text-slate-400" : "bg-amber-400/10 text-amber-200"}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${health.dot}`} />
          {health.label}
        </span>
        {autoRefresh ? (
          <span
            title="ราคาอัปเดตอัตโนมัติช่วงตลาดเปิดและนอกเวลาทำการ"
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 ${autoRefresh.pause ? "bg-white/[.04] text-slate-500" : autoRefresh.failures ? "bg-amber-400/10 text-amber-200" : "bg-emerald-500/10 text-emerald-300"}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${autoRefresh.pause ? "bg-slate-600" : autoRefresh.failures ? "bg-amber-400" : "animate-pulse bg-emerald-400"}`} />
            {autoRefresh.pause
              ? PAUSE_TEXT[autoRefresh.pause]
              : autoRefresh.failures
                ? "ดึงราคาช้าลง"
                : `อัปเดต ${AUTO_REFRESH.quoteMs / 1000} วิ${autoRefresh.lastAt ? ` · ${clock(autoRefresh.lastAt)}` : ""}`}
          </span>
        ) : null}
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="hidden whitespace-nowrap rounded-full border border-white/10 bg-[#0e131c] px-3 py-1 text-xs font-medium text-slate-200 hover:border-emerald-400/35 hover:text-white disabled:opacity-50 lg:inline-flex"
        >
          {refreshing ? "กำลังอัปเดต…" : "↻ อัปเดต"}
        </button>
      </div>
    </header>
  );
}
