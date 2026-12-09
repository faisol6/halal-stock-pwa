"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "halal-stock-pwa:install-dismissed:v1";
const noop = () => () => {};

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (window.navigator as { standalone?: boolean }).standalone === true;
}

function isDismissed() {
  try { return localStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; }
}

function detectIosInstallHint() {
  if (isStandalone() || isDismissed()) return false;
  const ua = window.navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
}

/** Registers the PWA Service Worker and offers a clean install prompt for Android/Desktop and iOS Safari. */
export function PwaInstallBanner() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installed, setInstalled] = useState(false);
  const iosEligible = useSyncExternalStore(noop, detectIosInstallHint, () => false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
    if (isStandalone() || isDismissed()) return;

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = () => {
    setDismissed(true);
    setPromptEvent(null);
    try { localStorage.setItem(DISMISS_KEY, "1"); } catch { /* ignore */ }
  };

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setPromptEvent(null);
  };

  const showIosHint = iosEligible && !dismissed;
  if (installed || dismissed || (!promptEvent && !showIosHint)) return null;

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3.5 py-2.5 text-xs text-emerald-100">
      {promptEvent ? (
        <>
          <span>ติดตั้ง <strong>Halal Stock</strong> ลงหน้าจอโฮมเพื่อเปิดใช้งานแบบแอปเต็มจอ</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void install()} className="rounded-lg bg-emerald-400 px-3 py-1.5 font-bold text-slate-950 hover:bg-emerald-300">
              ติดตั้งแอป
            </button>
            <button type="button" onClick={dismiss} className="rounded-lg border border-white/15 px-2.5 py-1.5 text-slate-300">
              ไว้ทีหลัง
            </button>
          </div>
        </>
      ) : (
        <>
          <span>ใช้บน iPhone แบบเต็มจอ: กดปุ่ม <strong>แชร์ (↑)</strong> ด้านล่าง แล้วเลือก <strong>เพิ่มไปยังหน้าจอโฮม</strong></span>
          <button type="button" onClick={dismiss} className="rounded-lg border border-white/15 px-2.5 py-1 text-slate-300">
            ปิด
          </button>
        </>
      )}
    </div>
  );
}
