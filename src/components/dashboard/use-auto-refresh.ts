"use client";
import { useEffect, useRef, useState } from "react";
import { nextDelayMs, pauseReason, type AutoRefreshPause } from "../../lib/auto-refresh";
import { isUsEquityExtendedOrOpen } from "../../lib/us-equity-session";

export interface AutoRefreshState { pause: AutoRefreshPause; lastAt: string | null; failures: number }
const RECHECK_MS = 30_000;

/**
 * Runs `task` every `baseMs` while US regular or extended-hours trading is active and the window is visible.
 * `task` resolves true when it got fresh data; false (or a throw) counts as a failure and backs off.
 * The newest `task` is always used without restarting the timer.
 */
export function useAutoRefresh(task: () => Promise<boolean>, baseMs: number): AutoRefreshState {
  const taskRef = useRef(task);
  useEffect(() => { taskRef.current = task; }, [task]);
  const [state, setState] = useState<AutoRefreshState>({ pause: null, lastAt: null, failures: 0 });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let failures = 0;
    let stopped = false;
    const schedule = (ms: number) => { if (!stopped) timer = setTimeout(run, ms); };
    const run = async () => {
      timer = null;
      const pause = pauseReason({ visible: document.visibilityState === "visible", marketOpen: isUsEquityExtendedOrOpen(new Date()) });
      if (pause) { setState((s) => (s.pause === pause ? s : { ...s, pause })); schedule(RECHECK_MS); return; }
      let ok = false;
      try { ok = await taskRef.current(); } catch { ok = false; }
      if (stopped) return;
      failures = ok ? 0 : failures + 1;
      setState((s) => ({ pause: null, failures, lastAt: ok ? new Date().toISOString() : s.lastAt }));
      schedule(nextDelayMs(failures, baseMs));
    };
    // Coming back to the window refreshes right away instead of waiting for the next tick.
    const onVisible = () => { if (document.visibilityState === "visible" && timer) { clearTimeout(timer); timer = null; void run(); } };
    document.addEventListener("visibilitychange", onVisible);
    schedule(baseMs);
    return () => { stopped = true; if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [baseMs]);

  return state;
}
