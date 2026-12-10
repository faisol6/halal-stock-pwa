"use client";
import { useSyncExternalStore } from "react";

export const DASHBOARD_TABS = [
  { id: "today", label: "หน้าหลัก", shortLabel: "หน้าหลัก", hint: "ค้นหา · ตลาดวันนี้ · Watchlist · ปฏิทิน · Fed · CPI" },
  { id: "stock", label: "วิเคราะห์หุ้น", shortLabel: "วิเคราะห์", hint: "กราฟ · โซนรับ-ต้าน · Halal · ข่าว" },
  { id: "find", label: "หาหุ้น", shortLabel: "หาหุ้น", hint: "Stage 2 ใกล้โซนรับ · เรดาร์ข่าว" },
  { id: "short-term", label: "⚡ เล่นสั้น", shortLabel: "เล่นสั้น", hint: "วิเคราะห์เป้า +10% · สแกนตัววิ่งแรง · ตลาดวันนี้" },
] as const;

export type DashboardTab = (typeof DASHBOARD_TABS)[number]["id"];

const parse = (hash: string): DashboardTab => {
  if (hash === "#watchlist") return "today";
  return DASHBOARD_TABS.find((t) => `#${t.id}` === hash)?.id ?? "today";
};
const subscribe = (notify: () => void) => { window.addEventListener("hashchange", notify); return () => window.removeEventListener("hashchange", notify); };

/** The open tab lives in the URL hash, so reload and the back button keep it. */
export function useDashboardTab(): [DashboardTab, (tab: DashboardTab) => void] {
  const tab = useSyncExternalStore(subscribe, () => parse(window.location.hash), () => "today" as const);
  const open = (next: DashboardTab) => {
    if (parse(window.location.hash) !== next) window.location.hash = next;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return [tab, open];
}

export function DashboardTabs({ tab, onChange, badges = {} }: { tab: DashboardTab; onChange: (tab: DashboardTab) => void; badges?: Partial<Record<DashboardTab, string | null>> }) {
  return (
    <nav aria-label="ส่วนของหน้า" className="sticky top-0 z-30 -mx-4 mb-5 mt-3 hidden border-b border-white/[.08] bg-[#070a0f]/92 px-4 py-2 backdrop-blur-md md:block sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div role="tablist" className="flex gap-1.5 overflow-x-auto">
        {DASHBOARD_TABS.map((t) => {
          const active = t.id === tab;
          const isShortTerm = t.id === "short-term";
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={t.hint}
              onClick={() => onChange(t.id)}
              className={`shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                active
                  ? isShortTerm
                    ? "bg-amber-400/18 text-amber-200 ring-1 ring-amber-400/30"
                    : "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/25"
                  : isShortTerm
                    ? "text-amber-300/75 hover:bg-amber-400/10 hover:text-amber-100"
                    : "text-slate-400 hover:bg-white/[.05] hover:text-slate-100"
              }`}
            >
              {t.label}
              {badges[t.id] ? (
                <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${t.id === "today" ? "bg-rose-500 text-white" : "bg-white/12 text-slate-100"}`}>
                  {badges[t.id]}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function TabIcon({ id }: { id: DashboardTab }) {
  const props = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  switch (id) {
    case "today":
      return <svg {...props}><path d="m3 10.5 9-7 9 7" /><path d="M5 9.5V20h14V9.5" /></svg>;
    case "stock":
      return <svg {...props}><path d="M4 19h16M7 15v-4M12 15V7M17 15v-6" /></svg>;
    case "find":
      return <svg {...props}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
    case "short-term":
      return <svg {...props}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>;
  }
}

/** Fixed thumb-reachable 4-tab bottom navigation bar for phones (md:hidden) with iOS safe-area inset support. */
export function MobileBottomNav({ tab, onChange, badges = {} }: { tab: DashboardTab; onChange: (tab: DashboardTab) => void; badges?: Partial<Record<DashboardTab, string | null>> }) {
  return (
    <nav aria-label="เมนูหลักมือถือ" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-white/[.08] bg-[#0a0e16]/95 backdrop-blur-xl md:hidden">
      <div role="tablist" className="mx-auto grid max-w-lg grid-cols-4 gap-1 px-2 pt-1.5">
        {DASHBOARD_TABS.map((t) => {
          const active = t.id === tab;
          const badge = badges[t.id];
          const isStock = t.id === "stock";
          const isShortTerm = t.id === "short-term";
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(t.id)}
              className={`relative flex flex-col items-center justify-center rounded-xl py-1.5 text-[10px] font-semibold transition ${
                active
                  ? isShortTerm
                    ? "bg-amber-400/15 text-amber-200"
                    : "bg-emerald-500/15 text-emerald-300"
                  : isShortTerm
                    ? "text-amber-300/75"
                    : "text-slate-400"
              }`}
            >
              <TabIcon id={t.id} />
              <span className="mt-1 max-w-full truncate px-1">{isStock && badge ? badge : t.shortLabel}</span>
              {badge && !isStock ? (
                <span className="absolute right-3 top-1 rounded-full bg-rose-500 px-1.5 text-[9px] font-bold text-white">
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
