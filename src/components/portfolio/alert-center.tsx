"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Alert } from "../../lib/alerts";
import { useLocalData } from "./use-portfolio";

interface AlertsResponse { alerts: Alert[]; checked: number; failed: string[]; checkedAt: string }
const SEEN_KEY = "halal-stock-pwa:alerts-seen:v1";
const EVERY_MS = 5 * 60_000;
const TONE: Record<Alert["level"], string> = {
  bad: "border-rose-400/40 bg-rose-400/10 text-rose-100",
  warn: "border-amber-300/40 bg-amber-300/10 text-amber-100",
  good: "border-emerald-400/40 bg-emerald-400/10 text-emerald-100",
  info: "border-sky-400/30 bg-sky-400/10 text-sky-100",
};
const noop = () => () => {};
const ICON: Record<Alert["level"], string> = { bad: "⛔", warn: "⚠", good: "✓", info: "◎" };

function readSeen(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[]); } catch { return new Set(); }
}
function writeSeen(ids: Set<string>) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...ids].slice(-500))); } catch { /* private mode */ }
}

/** Checks the user's browser-stored Watchlist every 5 minutes while the app is open and visible. */
export function AlertCenter({ onSelect, onUnreadChange, onAlertsChange }: { onSelect: (ticker: string) => void; onUnreadChange?: (count: number) => void; onAlertsChange?: (alerts: Alert[] | null) => void }) {
  const local = useLocalData();
  const tickersKey = local.watchlist.join(",");
  const reviewsKey = JSON.stringify(local.halalReviews);
  const [data, setData] = useState<AlertsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : readSeen()));
  const browserPermission = useSyncExternalStore(noop, () => ("Notification" in window ? Notification.permission : "unsupported"), () => "unsupported" as const);
  const [asked, setAsked] = useState<NotificationPermission | null>(null);
  const permission = asked ?? browserPermission;
  const notified = useRef(new Set<string>());

  const check = useCallback(async () => {
    const tickers = tickersKey ? tickersKey.split(",") : [];
    if (!tickers.length) {
      setData({ alerts: [], checked: 0, failed: [], checkedAt: new Date().toISOString() });
      setError(null);
      return;
    }
    setChecking(true);
    try {
      const reviews = JSON.parse(reviewsKey);
      const response = await fetch("/api/live/alerts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tickers, reviews }),
      });
      if (!response.ok) throw new Error("ตรวจการแจ้งเตือนไม่สำเร็จ");
      const next = await response.json() as AlertsResponse;
      setData(next); setError(null);
      if ("Notification" in window && Notification.permission === "granted") {
        const already = readSeen();
        for (const alert of next.alerts) {
          if (already.has(alert.id) || notified.current.has(alert.id) || (alert.type !== "IN_ZONE" && alert.type !== "CHECKLIST_PASS")) continue;
          notified.current.add(alert.id);
          new Notification(alert.title, { body: alert.detail, tag: alert.id });
        }
      }
    } catch (e) { setError(e instanceof Error ? e.message : "ตรวจไม่สำเร็จ"); }
    finally { setChecking(false); }
  }, [tickersKey, reviewsKey]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = () => { if (document.visibilityState === "visible") void check(); timer = setTimeout(run, EVERY_MS); };
    run();
    const onVisible = () => { if (document.visibilityState === "visible" && data && Date.now() - Date.parse(data.checkedAt) > EVERY_MS) void check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [check]);

  const markAllRead = () => { const next = new Set([...seen, ...(data?.alerts ?? []).map((a) => a.id)]); writeSeen(next); setSeen(next); };
  const askPermission = async () => { if ("Notification" in window) setAsked(await Notification.requestPermission()); };

  const alerts = data?.alerts ?? [];
  const unread = alerts.filter((a) => !seen.has(a.id)).length;
  useEffect(() => { onUnreadChange?.(unread); }, [unread, onUnreadChange]);
  useEffect(() => { onAlertsChange?.(data?.alerts ?? null); }, [data, onAlertsChange]);

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className={`rounded-full px-2 py-1 font-bold ${unread ? "bg-rose-400/20 text-rose-100" : "bg-white/10 text-slate-300"}`}>{unread ? `ใหม่ ${unread}` : "ไม่มีรายการใหม่"}</span>
      <span className="text-slate-400">{data ? `ตรวจ ${data.checked} ตัว · ${new Date(data.checkedAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}` : "กำลังตรวจครั้งแรก…"}{data?.failed.length ? ` · ตรวจไม่ได้: ${data.failed.join(", ")}` : ""}</span>
      <div className="ml-auto flex gap-2">
        <button type="button" onClick={() => void check()} disabled={checking} className="rounded-lg border border-white/15 px-2.5 py-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-50">{checking ? "กำลังตรวจ…" : "ตรวจตอนนี้"}</button>
        {unread ? <button type="button" onClick={markAllRead} className="rounded-lg border border-white/15 px-2.5 py-1.5 text-slate-200 hover:bg-white/10">อ่านแล้วทั้งหมด</button> : null}
        {permission === "default" ? <button type="button" onClick={() => void askPermission()} className="rounded-lg border border-sky-400/40 px-2.5 py-1.5 text-sky-100 hover:bg-sky-400/10">เปิดแจ้งเตือนบนเครื่อง</button> : null}
      </div>
    </div>
    {error ? <p className="text-sm text-amber-300">{error}</p> : null}
    {!local.watchlist.length ? <p className="text-sm text-slate-400">เพิ่มหุ้นเข้า Watchlist เพื่อรับการแจ้งเตือนเมื่อราคาเข้าโซนรับหรือผ่านเช็กลิสต์</p>
      : data && !alerts.length ? <p className="text-sm text-slate-400">ตอนนี้ยังไม่มีหุ้นใน Watchlist ที่แตะโซนรับ ใกล้โซนรับ หรือผ่านเช็กลิสต์</p> : null}
    <ul className="space-y-2">{alerts.map((a) => <li key={a.id}>
      <button type="button" onClick={() => { onSelect(a.ticker); const next = new Set(seen).add(a.id); writeSeen(next); setSeen(next); }} className={`w-full rounded-xl border p-3 text-left ${TONE[a.level]} ${seen.has(a.id) ? "opacity-60" : ""}`}>
        <p className="text-sm font-bold">{ICON[a.level]} {a.title}{!seen.has(a.id) ? <span className="ml-2 rounded bg-white/20 px-1.5 text-[10px]">ใหม่</span> : null}</p>
        <p className="mt-1 text-xs leading-5 opacity-90">{a.detail}</p>
      </button>
    </li>)}</ul>
    <p className="text-[11px] leading-5 text-slate-500">ตรวจทุก 5 นาทีเฉพาะตอนเปิดแอปอยู่ · ราคาอาจช้ากว่าตลาด · การแจ้งเตือนคือให้กลับมาดู ไม่ใช่คำแนะนำซื้อขาย{permission === "denied" ? " · เบราว์เซอร์ปิดการแจ้งเตือนของเว็บนี้ไว้" : ""}</p>
  </div>;
}
