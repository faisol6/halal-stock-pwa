"use client";
import { useSyncExternalStore } from "react";

export const DASHBOARD_TABS = [
  { id: "today", label: "วันนี้", shortLabel: "วันนี้", icon: "◎", hint: "แจ้งเตือน · ปฏิทิน · Watchlist · Fed · เศรษฐกิจ" },
  { id: "stock", label: "วิเคราะห์หุ้น", shortLabel: "วิเคราะห์", icon: "▤", hint: "โซนรับ · Stage · กราฟ · Halal · ข่าว" },
  { id: "find", label: "หาหุ้น", shortLabel: "หาหุ้น", icon: "⌕", hint: "Stage 2 ใกล้โซนรับ · Radar" },
  { id: "short-term", label: "⚡ เล่นสั้น", shortLabel: "เล่นสั้น", icon: "⚡", hint: "โหมดแยกเฉพาะ: Market Pulse · ADR/RVOL · ORB/VWAP · แบ่งขาย" },
  { id: "watchlist", label: "Watchlist", shortLabel: "Watchlist", icon: "★", hint: "ค้นหาและจัดการรายการหุ้นที่ติดตาม", mobileOnly: true },
] as const;

export type DashboardTab = (typeof DASHBOARD_TABS)[number]["id"];

const parse = (hash: string): DashboardTab => DASHBOARD_TABS.find((t) => `#${t.id}` === hash)?.id ?? "today";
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
    <nav aria-label="ส่วนของหน้า" className="sticky top-0 z-30 -mx-4 mb-5 mt-3 hidden border-b border-white/[.07] bg-[#090b10]/90 px-4 py-2 backdrop-blur md:block sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div role="tablist" className="flex gap-1 overflow-x-auto">
        {DASHBOARD_TABS.map((t) => {
          const active = t.id === tab;
          const mobileOnly = "mobileOnly" in t && t.mobileOnly;
          const isShortTerm = t.id === "short-term";
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={t.hint}
              onClick={() => onChange(t.id)}
              className={`${mobileOnly ? "xl:hidden" : ""} shrink-0 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                active
                  ? isShortTerm ? "bg-amber-400/20 text-amber-100" : "bg-white/10 text-white"
                  : isShortTerm ? "text-amber-300/80 hover:bg-amber-400/10 hover:text-amber-100" : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
              }`}
            >
              {t.label}
              {badges[t.id] ? (
                <span className={`ml-1.5 rounded-full px-1.5 text-[10px] ${t.id === "today" ? "bg-rose-500 text-white" : "bg-white/15 text-slate-100"}`}>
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
  const props = { width: 19, height: 19, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  switch (id) {
    case "today":
      return <svg {...props}><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M8 2v4M16 2v4M3 10h18M8 14h4" /></svg>;
    case "stock":
      return <svg {...props}><path d="M4 19h16M7 15v-4M12 15V7M17 15v-6" /></svg>;
    case "find":
      return <svg {...props}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
    case "short-term":
      return <svg {...props}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>;
    case "watchlist":
      return <svg {...props}><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z" /></svg>;
  }
}

/** Fixed thumb-reachable 5-tab bottom navigation bar for phones (md:hidden) with iOS safe-area inset support. */
export function MobileBottomNav({ tab, onChange, badges = {} }: { tab: DashboardTab; onChange: (tab: DashboardTab) => void; badges?: Partial<Record<DashboardTab, string | null>> }) {
  return (
    <nav aria-label="เมนูหลักมือถือ" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0b0f16]/95 backdrop-blur-lg md:hidden">
      <div role="tablist" className="mx-auto grid max-w-lg grid-cols-5 gap-0.5 px-1.5 pt-1.5">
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
                  ? isShortTerm ? "bg-amber-400/15 text-amber-200" : "bg-emerald-400/12 text-emerald-200"
                  : isShortTerm ? "text-amber-300/80" : "text-slate-400"
              }`}
            >
              <TabIcon id={t.id} />
              <span className="mt-1 max-w-full truncate px-0.5">{isStock && badge ? badge : t.shortLabel}</span>
              {badge && !isStock ? (
                <span className={`absolute right-1.5 top-1 rounded-full px-1.5 text-[9px] font-bold ${t.id === "today" ? "bg-rose-500 text-white" : "bg-sky-400/25 text-sky-100"}`}>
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
