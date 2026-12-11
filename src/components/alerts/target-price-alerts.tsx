"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  distanceToTargetPct,
  NEAR_PERCENT_CHOICES,
  normalizeAlertInput,
  type PriceAlertDirection,
  type TargetPriceAlert,
} from "../../lib/price-alerts";
import type { PushServerStatus } from "../../server/price-alerts-store";
import type { StockSummary } from "../../types/market";
import { useLocalData } from "../portfolio/use-portfolio";

const CREDS_KEY = "halal-stock-pwa:device-creds:v1";
const LOCAL_ALERTS_KEY = "halal-stock-pwa:target-alerts:v1";
const EVENT = "halal-target-alerts-updated";

interface DeviceCreds {
  deviceId: string;
  deviceSecret: string;
}

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function getOrCreateCreds(): DeviceCreds {
  try {
    const raw = localStorage.getItem(CREDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DeviceCreds>;
      if (typeof parsed.deviceId === "string" && typeof parsed.deviceSecret === "string" && parsed.deviceSecret.length >= 16) {
        return { deviceId: parsed.deviceId, deviceSecret: parsed.deviceSecret };
      }
    }
  } catch { /* ignore */ }
  const created: DeviceCreds = { deviceId: randomHex(12), deviceSecret: randomHex(24) };
  try { localStorage.setItem(CREDS_KEY, JSON.stringify(created)); } catch { /* private mode */ }
  return created;
}

function readLocalAlerts(): TargetPriceAlert[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_ALERTS_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as TargetPriceAlert[]) : [];
  } catch { return []; }
}

function writeLocalAlerts(alerts: TargetPriceAlert[]) {
  try { localStorage.setItem(LOCAL_ALERTS_KEY, JSON.stringify(alerts)); } catch { /* quota */ }
  window.dispatchEvent(new Event(EVENT));
}

let cachedRaw: string | null = null;
let cachedSnapshot: TargetPriceAlert[] = [];
const EMPTY_ALERTS: TargetPriceAlert[] = [];

function getLocalAlertsSnapshot(): TargetPriceAlert[] {
  if (typeof window === "undefined") return EMPTY_ALERTS;
  const raw = localStorage.getItem(LOCAL_ALERTS_KEY);
  if (raw === cachedRaw) return cachedSnapshot;
  cachedRaw = raw;
  cachedSnapshot = readLocalAlerts();
  return cachedSnapshot;
}

const subscribeAlerts = (notify: () => void) => {
  window.addEventListener(EVENT, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(EVENT, notify);
    window.removeEventListener("storage", notify);
  };
};

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function authHeaders(): Record<string, string> {
  const creds = getOrCreateCreds();
  return { "x-device-id": creds.deviceId, "x-device-secret": creds.deviceSecret };
}

const noop = () => () => {};
const fmtPrice = (v: number) => `$${v.toFixed(v < 1 ? 4 : 2)}`;
const inputCls = "mt-1 w-full rounded-xl border border-white/10 bg-[#070a0f] px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-emerald-400/60 focus:outline-none";

function usePushSupport() {
  const standalone = useSyncExternalStore(
    noop,
    () => window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone),
    () => false,
  );
  const ios = useSyncExternalStore(
    noop,
    () => /iphone|ipad|ipod/i.test(navigator.userAgent),
    () => false,
  );
  const pushSupported = useSyncExternalStore(
    noop,
    () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
    () => false,
  );
  return { standalone, ios, pushSupported };
}

export async function createTargetAlert(input: {
  ticker: string;
  targetPrice: number;
  direction: PriceAlertDirection;
  nearPercent: number;
  includeExtendedHours: boolean;
  note: string;
}): Promise<{ alerts: TargetPriceAlert[]; synced: boolean }> {
  const clean = normalizeAlertInput(input);
  try {
    const res = await fetch("/api/price-alerts", {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders() },
      body: JSON.stringify(clean),
    });
    if (res.ok) {
      const body = (await res.json()) as { alerts: TargetPriceAlert[] };
      writeLocalAlerts(body.alerts);
      return { alerts: body.alerts, synced: true };
    }
    if (res.status !== 503) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(err.message ?? "บันทึกแจ้งเตือนไม่สำเร็จ");
    }
  } catch (e) {
    if (e instanceof Error && !e.message.includes("Failed to fetch")) {
      // Only fall back to local if server Redis is not configured (503)
      if (e.message !== "REDIS_NOT_CONFIGURED") throw e;
    }
  }
  // Local fallback when Redis isn't connected yet
  const local = readLocalAlerts();
  const created: TargetPriceAlert = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...clean,
    enabled: true,
    nearNotifiedAt: null,
    hitNotifiedAt: null,
    createdAt: new Date().toISOString(),
  };
  const next = [created, ...local];
  writeLocalAlerts(next);
  return { alerts: next, synced: false };
}

/** Compact inline form used both on Home card and inside the Stock page quick-alert modal. */
export function QuickTargetAlertForm({
  defaultTicker = "",
  defaultPrice = null,
  watchlist = [],
  onCreated,
}: {
  defaultTicker?: string;
  defaultPrice?: number | null;
  watchlist?: string[];
  onCreated?: (synced: boolean) => void;
}) {
  const [ticker, setTicker] = useState(defaultTicker);
  const [targetPrice, setTargetPrice] = useState(() => (defaultPrice ? String(Number((defaultPrice * 0.98).toFixed(2))) : ""));
  const [direction, setDirection] = useState<PriceAlertDirection>("BELOW");
  const [nearPercent, setNearPercent] = useState<number>(1.5);
  const [includeExtendedHours, setIncludeExtendedHours] = useState(true);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const { synced } = await createTargetAlert({
        ticker,
        targetPrice: Number(targetPrice),
        direction,
        nearPercent,
        includeExtendedHours,
        note,
      });
      setFeedback({
        ok: true,
        text: synced ? `ตั้งแจ้งเตือน ${ticker.trim().toUpperCase()} เรียบร้อย (ซิงก์เข้าเซิร์ฟเวอร์แล้ว)` : `บันทึก ${ticker.trim().toUpperCase()} ในเครื่องแล้ว (รอต่อ Upstash เพื่อเด้งตอนล็อกจอ)`,
      });
      if (!defaultTicker) setTicker("");
      setTargetPrice("");
      setNote("");
      onCreated?.(synced);
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : "ตั้งแจ้งเตือนไม่สำเร็จ" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2.5">
      {!defaultTicker && watchlist.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1 text-[11px]">
          <span className="text-slate-500">เลือกเร็ว:</span>
          {watchlist.slice(0, 8).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTicker(t)}
              className={`rounded-full border px-2 py-0.5 font-semibold ${ticker === t ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200" : "border-white/10 text-slate-400 hover:text-slate-200"}`}
            >
              {t}
            </button>
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="text-[11px] text-slate-400">
          ชื่อหุ้น
          <input
            className={inputCls}
            value={ticker}
            onChange={(e) => setTicker(e.target.value.toUpperCase())}
            placeholder="เช่น NVDA"
            required
          />
        </label>
        <label className="text-[11px] text-slate-400">
          ราคาเป้าหมาย ($)
          <input
            className={inputCls}
            inputMode="decimal"
            value={targetPrice}
            onChange={(e) => setTargetPrice(e.target.value)}
            placeholder={defaultPrice ? `ตอนนี้ ${defaultPrice.toFixed(2)}` : "เช่น 125"}
            required
          />
        </label>
        <label className="text-[11px] text-slate-400">
          เงื่อนไข
          <select className={inputCls} value={direction} onChange={(e) => setDirection(e.target.value as PriceAlertDirection)}>
            <option value="BELOW">ลงมาถึง (รอซื้อ)</option>
            <option value="ABOVE">ขึ้นไปถึง (รอขาย)</option>
          </select>
        </label>
        <label className="text-[11px] text-slate-400">
          เตือนล่วงหน้า
          <select className={inputCls} value={nearPercent} onChange={(e) => setNearPercent(Number(e.target.value))}>
            {NEAR_PERCENT_CHOICES.map((p) => (
              <option key={p} value={p}>{p === 0 ? "เฉพาะตอนแตะราคา" : `ใกล้ถึงภายใน ${p}%`}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#070a0f] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-emerald-400/60 focus:outline-none"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="บันทึกสั้นๆ เช่น ไม้แรก 10k (ไม่บังคับ)"
        />
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
          <input
            type="checkbox"
            checked={includeExtendedHours}
            onChange={(e) => setIncludeExtendedHours(e.target.checked)}
            className="accent-emerald-400"
          />
          รวมราคา AH/PM
        </label>
        <button
          type="submit"
          disabled={saving || !ticker.trim() || !targetPrice.trim()}
          className="shrink-0 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-40"
        >
          {saving ? "กำลังบันทึก…" : "+ ตั้งแจ้งเตือน"}
        </button>
      </div>

      {feedback ? (
        <p className={`text-xs ${feedback.ok ? "text-emerald-300" : "text-amber-300"}`}>{feedback.text}</p>
      ) : null}
    </form>
  );
}

/** Main Home-tab card for Target Price Alerts with real iPhone Lock-Screen Web Push. */
export function TargetPriceAlertsCard({
  watchlistStocks,
  onSelectTicker,
}: {
  watchlistStocks: StockSummary[];
  onSelectTicker: (ticker: string) => void;
}) {
  const local = useLocalData();
  const alerts = useSyncExternalStore(subscribeAlerts, getLocalAlertsSnapshot, () => EMPTY_ALERTS);
  const { standalone, ios, pushSupported } = usePushSupport();

  const [serverStatus, setServerStatus] = useState<PushServerStatus | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busyPush, setBusyPush] = useState(false);
  const [pushMessage, setPushMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const stockPrices = new Map(watchlistStocks.map((s) => [s.ticker, s.extendedHours?.price ?? s.price]));

  const syncFromServer = useCallback(async () => {
    try {
      const [cfgRes, stateRes] = await Promise.all([
        fetch("/api/push/config", { cache: "no-store" }),
        fetch("/api/price-alerts", { headers: authHeaders(), cache: "no-store" }),
      ]);
      if (cfgRes.ok) setServerStatus((await cfgRes.json()) as PushServerStatus);
      if (stateRes.ok) {
        const body = (await stateRes.json()) as { alerts: TargetPriceAlert[]; subscribed: boolean };
        setSubscribed(body.subscribed);
        writeLocalAlerts(body.alerts);
      }
    } catch { /* ignore network hiccup */ }
  }, []);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      try {
        const cfgRes = await fetch("/api/push/config", { cache: "no-store" });
        const cfg = cfgRes.ok ? ((await cfgRes.json()) as PushServerStatus) : null;
        if (alive && cfg) setServerStatus(cfg);
        if (cfg?.redisConfigured) {
          const stateRes = await fetch("/api/price-alerts", { headers: authHeaders(), cache: "no-store" });
          if (alive && stateRes.ok) {
            const body = (await stateRes.json()) as { alerts: TargetPriceAlert[]; subscribed: boolean };
            setSubscribed(body.subscribed);
            writeLocalAlerts(body.alerts);
          }
        }
      } catch { /* offline */ }
    };
    void run();
    return () => { alive = false; };
  }, []);

  const enableIphonePush = async () => {
    setBusyPush(true);
    setPushMessage(null);
    try {
      if (!serverStatus?.readyForBackgroundPush || !serverStatus.vapidPublicKey) {
        throw new Error("เซิร์ฟเวอร์ยังตั้งค่า Upstash Redis หรือคีย์ VAPID ไม่ครบ — ดูรายการด้านล่าง");
      }
      if (ios && !standalone) {
        throw new Error("บน iPhone ต้องเปิดจากไอคอนบนหน้าจอโฮม (Add to Home Screen) ก่อนจึงจะเปิดแจ้งเตือนได้");
      }
      if (!pushSupported) {
        throw new Error("เบราว์เซอร์นี้ยังไม่รองรับ Web Push (iPhone ต้อง iOS 16.4+ และเปิดจากหน้าจอโฮม)");
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        throw new Error("ยังไม่ได้อนุญาตการแจ้งเตือน — ไปเปิดใน Settings → Notifications → Halal Stock");
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(serverStatus.vapidPublicKey),
        });
      }
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      const body = (await res.json()) as { subscribed?: boolean; message?: string };
      if (!res.ok) throw new Error(body.message ?? "บันทึกการแจ้งเตือนไม่สำเร็จ");
      setSubscribed(true);
      setPushMessage({ ok: true, text: "เปิดแจ้งเตือนเข้า iPhone สำเร็จแล้ว! ลองกด “ทดสอบส่ง” ได้เลย" });
    } catch (e) {
      setPushMessage({ ok: false, text: e instanceof Error ? e.message : "เปิดแจ้งเตือนไม่สำเร็จ" });
    } finally {
      setBusyPush(false);
    }
  };

  const sendTestPush = async () => {
    setBusyPush(true);
    setPushMessage(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST", headers: authHeaders() });
      const body = (await res.json()) as { sent?: boolean; message?: string };
      if (!res.ok) throw new Error(body.message ?? "ส่งทดสอบไม่สำเร็จ");
      setPushMessage({ ok: true, text: "ส่งแจ้งเตือนทดสอบแล้ว! เช็กที่หน้าจอมือถือของคุณได้เลย" });
    } catch (e) {
      setPushMessage({ ok: false, text: e instanceof Error ? e.message : "ส่งทดสอบไม่สำเร็จ" });
    } finally {
      setBusyPush(false);
    }
  };

  const resetAlert = async (id: string) => {
    try {
      const res = await fetch("/api/price-alerts", {
        method: "PATCH",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        const body = (await res.json()) as { alerts: TargetPriceAlert[] };
        writeLocalAlerts(body.alerts);
        return;
      }
    } catch { /* fallback local */ }
    writeLocalAlerts(alerts.map((a) => (a.id === id ? { ...a, nearNotifiedAt: null, hitNotifiedAt: null } : a)));
  };

  const removeAlert = async (id: string) => {
    try {
      const res = await fetch(`/api/price-alerts?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.ok) {
        const body = (await res.json()) as { alerts: TargetPriceAlert[] };
        writeLocalAlerts(body.alerts);
        return;
      }
    } catch { /* fallback local */ }
    writeLocalAlerts(alerts.filter((a) => a.id !== id));
  };

  const ready = Boolean(serverStatus?.readyForBackgroundPush);

  return (
    <section className="rounded-2xl border border-white/[.08] bg-[#0e131c] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-white">🔔 แจ้งเตือนราคาเป้าหมาย</h2>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                subscribed && ready
                  ? "bg-emerald-500/15 text-emerald-300"
                  : ready
                    ? "bg-amber-400/15 text-amber-200"
                    : "bg-white/[.06] text-slate-400"
              }`}
            >
              {subscribed && ready ? "✓ เด้งเข้า iPhone แล้ว" : ready ? "กดเปิด Push บนเครื่องนี้" : "รอตั้งค่าเซิร์ฟเวอร์"}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">ตั้งราคาที่คุณต้องการซื้อ/ขายเอง แยกจากโซนรับ · เตือนเมื่อใกล้ถึงและเมื่อแตะราคา</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ready && !subscribed ? (
            <button
              type="button"
              disabled={busyPush}
              onClick={() => void enableIphonePush()}
              className="rounded-xl bg-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
            >
              {busyPush ? "กำลังเปิด…" : "เปิดแจ้งเตือน iPhone"}
            </button>
          ) : null}
          {ready && subscribed ? (
            <button
              type="button"
              disabled={busyPush}
              onClick={() => void sendTestPush()}
              className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
            >
              {busyPush ? "กำลังส่ง…" : "ทดสอบเด้ง"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="rounded-xl border border-white/15 bg-[#141b26] px-3 py-1.5 text-xs font-semibold text-white hover:border-emerald-400/40"
          >
            {showAdd ? "ปิดฟอร์ม" : "+ ตั้งราคา"}
          </button>
        </div>
      </div>

      {pushMessage ? (
        <p className={`mt-2.5 text-xs ${pushMessage.ok ? "text-emerald-300" : "text-amber-300"}`}>{pushMessage.text}</p>
      ) : null}

      {showAdd ? (
        <div className="mt-3 rounded-xl border border-white/[.08] bg-[#141b26]/70 p-3">
          <QuickTargetAlertForm
            watchlist={local.watchlist}
            onCreated={() => {
              void syncFromServer();
            }}
          />
        </div>
      ) : null}

      {alerts.length ? (
        <div className="mt-3 space-y-2">
          {alerts.map((a) => {
            const cur = stockPrices.get(a.ticker) ?? null;
            const dist = distanceToTargetPct(cur, a.targetPrice);
            const statusText = a.hitNotifiedAt
              ? "✓ ถึงราคาแล้ว"
              : a.nearNotifiedAt
                ? "🔔 ใกล้ถึงแล้ว"
                : "กำลังเฝ้าดู";
            const statusTone = a.hitNotifiedAt
              ? "bg-emerald-500/15 text-emerald-300"
              : a.nearNotifiedAt
                ? "bg-amber-400/15 text-amber-200"
                : "bg-white/[.06] text-slate-300";

            return (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[.07] bg-[#141b26]/60 px-3 py-2.5">
                <button type="button" onClick={() => onSelectTicker(a.ticker)} className="min-w-0 flex-1 text-left">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">{a.ticker}</span>
                    <span className="text-xs font-semibold tabular-nums text-emerald-300">
                      {a.direction === "BELOW" ? "≤" : "≥"} {fmtPrice(a.targetPrice)}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusTone}`}>{statusText}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {a.nearPercent > 0 ? `เตือนก่อนถึง ${a.nearPercent}%` : "เฉพาะแตะราคา"}
                    {a.includeExtendedHours ? " · รวม AH/PM" : ""}
                    {cur !== null ? ` · ตอนนี้ ${fmtPrice(cur)} (${dist !== null ? `${dist > 0 ? "+" : ""}${dist.toFixed(1)}%` : ""})` : ""}
                    {a.note ? ` · ${a.note}` : ""}
                  </p>
                </button>
                <div className="flex items-center gap-1">
                  {a.hitNotifiedAt || a.nearNotifiedAt ? (
                    <button
                      type="button"
                      onClick={() => void resetAlert(a.id)}
                      className="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                    >
                      รีเซ็ต
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void removeAlert(a.id)}
                    aria-label={`ลบแจ้งเตือน ${a.ticker}`}
                    className="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-400 hover:border-rose-400/40 hover:text-rose-300"
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-500">
          ยังไม่ได้ตั้งราคาเป้าหมาย — กด <strong className="text-slate-300">+ ตั้งราคา</strong> เพื่อตั้งเช่น <code className="text-slate-300">NVDA ≤ $125</code>
        </p>
      )}

      {serverStatus && (!serverStatus.readyForBackgroundPush || !serverStatus.cronSecretConfigured) ? (
        <details className="mt-3 rounded-xl border border-white/[.07] bg-[#070a0f]/60 p-2.5 text-[11px] text-slate-400">
          <summary className="cursor-pointer font-medium text-slate-300">สถานะตั้งค่าเซิร์ฟเวอร์แจ้งเตือนตอนล็อกจอ (ฟรี ฿0) ▾</summary>
          <ul className="mt-2 space-y-1">
            <li>{serverStatus.redisConfigured ? "✅" : "⬜"} Upstash Redis (เก็บรายการแจ้งเตือน)</li>
            <li>{serverStatus.vapidConfigured ? "✅" : "⬜"} VAPID Keys (ส่ง Push เข้า iPhone)</li>
            <li>{serverStatus.cronSecretConfigured ? "✅" : "⬜"} CRON_SECRET + cron-job.org (เช็กราคาทุก 1–5 นาที)</li>
          </ul>
        </details>
      ) : null}
    </section>
  );
}
