interface PanelStateProps {
  message?: string;
  className?: string;
}

export function PanelLoading({
  message = "กำลังโหลดข้อมูล / Loading...",
  className = "h-48",
}: PanelStateProps) {
  return (
    <div
      className={`${className} grid animate-pulse place-items-center rounded-xl bg-white/[0.025] text-xs text-slate-600`}
      role="status"
    >
      {message}
    </div>
  );
}

export function PanelEmpty({
  message = "ยังไม่มีข้อมูล / No data available",
  className = "h-32",
}: PanelStateProps) {
  return (
    <div
      className={`${className} grid place-items-center rounded-xl border border-dashed border-white/10 px-4 text-center text-xs text-slate-500`}
    >
      {message}
    </div>
  );
}

export function PanelError({
  message = "โหลดข้อมูลไม่สำเร็จ / Unable to load data",
  onRetry,
  className = "min-h-32",
}: PanelStateProps & { onRetry?: () => void }) {
  return (
    <div
      className={`${className} grid place-items-center rounded-xl border border-rose-400/15 bg-rose-400/5 px-4 py-6 text-center`}
      role="alert"
    >
      <div>
        <p className="text-xs text-rose-200">{message}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 rounded-lg border border-rose-300/20 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-rose-200 transition hover:bg-rose-300/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
          >
            ลองใหม่ / Retry
          </button>
        )}
      </div>
    </div>
  );
}
