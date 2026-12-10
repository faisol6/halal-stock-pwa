"use client";
import { useSyncExternalStore, type ReactNode } from "react";

interface PanelProps {
  children: ReactNode;
  className?: string;
  /** Kept for callers; no longer shown (the Thai title says it). */
  eyebrow?: string;
  title?: string;
  action?: ReactNode;
  /** A one-line hint under the title, also shown while folded. */
  subtitle?: ReactNode;
  /** With an id the panel can be folded; the choice is remembered in this browser. */
  id?: string;
  defaultOpen?: boolean;
}

const KEY = "halal-stock-terminal.panel-open.";

const EVENT = "halal-panel-open";
function readSaved(id: string): string | null { try { return localStorage.getItem(KEY + id); } catch { return null; } }
const subscribe = (notify: () => void) => { window.addEventListener(EVENT, notify); window.addEventListener("storage", notify); return () => { window.removeEventListener(EVENT, notify); window.removeEventListener("storage", notify); }; };

export function Panel({ children, className = "", title, action, subtitle, id, defaultOpen = true }: PanelProps) {
  const foldable = Boolean(id && title);
  // The server (and first paint) uses the default; the browser's saved choice applies after hydration.
  const saved = useSyncExternalStore(subscribe, () => (id ? readSaved(id) : null), () => null);
  const open = saved === null ? defaultOpen : saved === "1";
  const toggle = () => {
    try { if (id) localStorage.setItem(KEY + id, open ? "0" : "1"); } catch { /* storage may be unavailable */ }
    window.dispatchEvent(new Event(EVENT));
  };
  return (
    <section id={id ? `panel-${id}` : undefined} className={`min-w-0 scroll-mt-20 rounded-2xl border border-white/[.08] bg-[#0e131c] px-4 sm:px-5 ${foldable && !open ? "py-3.5" : "py-4 sm:py-5"} ${className}`}>
      {title || action ? (
        <header className={`flex items-start justify-between gap-3 ${!foldable || open ? "mb-3.5" : ""}`}>
          {foldable ? (
            <button type="button" onClick={toggle} aria-expanded={open} className="group flex min-w-0 flex-1 items-start gap-2 text-left">
              <span className={`mt-1 text-xs text-slate-500 transition group-hover:text-slate-300 ${open ? "rotate-90" : ""}`}>▶</span>
              <span className="min-w-0">
                <span className="block text-base font-semibold text-slate-100">{title}</span>
                {subtitle ? <span className="mt-0.5 block text-xs text-slate-500">{subtitle}</span> : null}
              </span>
            </button>
          ) : (
            <div className="min-w-0">
              {title ? <h2 className="text-base font-semibold text-slate-100">{title}</h2> : null}
              {subtitle ? <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p> : null}
            </div>
          )}
          {action}
        </header>
      ) : null}
      {/* Folded content stays mounted (hidden) so polling and alerts keep running. */}
      <div hidden={foldable && !open}>{children}</div>
    </section>
  );
}
