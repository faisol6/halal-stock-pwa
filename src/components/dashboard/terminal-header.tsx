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
    <header className="flex flex-wrap items-center gap-3 py-1">
      <BrandLogo size={34} className="shrink-0" />
      <div className="min-w-0">
        <h1 className="text-lg font-bold leading-tight text-white">Halal Stock Terminal</h1>
        <p className="text-xs text-slate-500">PWA วิเคราะห์หุ้น Halal &amp; Watchlist · ไม่ใช่คำแนะนำการลงทุน</p>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
        {/* Today's date on the New York market calendar. */}
        <span suppressHydrationWarning className="text-slate-400">{new Date().toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "America/New_York" })} (นิวยอร์ก)</span>
        <span title="สถานะข้อมูลแย่ที่สุดในทุกแผง · แต่ละแผงบอกแหล่งข้อมูลและเวลาอัปเดตของตัวเอง"
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ${health.calm ? "bg-white/5 text-slate-300" : "bg-amber-400/10 text-amber-200"}`}>
          <span className={`h-2 w-2 rounded-full ${health.dot}`} />{health.label}
        </span>
        {autoRefresh ? <span title="ราคาหุ้นที่เปิดอยู่และ Watchlist อัปเดตเองเฉพาะช่วงตลาดสหรัฐเปิดและหน้าต่างแสดงอยู่ · ราคาจากแหล่งฟรีอาจช้ากว่าตลาด"
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ${autoRefresh.pause ? "bg-white/5 text-slate-500" : autoRefresh.failures ? "bg-amber-400/10 text-amber-200" : "bg-emerald-400/10 text-emerald-200"}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${autoRefresh.pause ? "bg-slate-600" : autoRefresh.failures ? "bg-amber-400" : "animate-pulse bg-emerald-400"}`} />
          {autoRefresh.pause ? PAUSE_TEXT[autoRefresh.pause]
            : autoRefresh.failures ? "ดึงราคาไม่สำเร็จ · จะลองใหม่ช้าลง"
              : `ราคาอัปเดตเองทุก ${AUTO_REFRESH.quoteMs / 1000} วิ${autoRefresh.lastAt ? ` · ${clock(autoRefresh.lastAt)}` : ""}`}
        </span> : null}
        <button type="button" onClick={onRefresh} disabled={refreshing} className="rounded-full border border-white/10 px-3 py-1 text-slate-200 hover:bg-white/10 disabled:opacity-60">
          {refreshing ? "กำลังอัปเดต…" : "↻ อัปเดต"}
        </button>
      </div>
    </header>
  );
}
