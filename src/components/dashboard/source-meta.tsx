import type { DataSourceMeta } from "../../types/data-source";

const age = (ms:number) => ms < 60_000 ? `${Math.round(ms/1000)}s` : ms < 3_600_000 ? `${Math.round(ms/60_000)}m` : `${Math.round(ms/3_600_000)}h`;
const notices = (value:string|null) => [...new Set((value ?? "").split("|").map(item=>item.trim()).filter(Boolean))];
const timeLabel = (value:string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("th-TH", {timeZone:"Asia/Bangkok"}) : "ไม่ทราบเวลา";

export function SourceMeta({ meta }: { meta: DataSourceMeta }) {
  const statusTone:Record<DataSourceMeta["status"],string> = {
    LIVE:"text-emerald-300", FRESH_CACHE:"text-teal-300", DELAYED:"text-sky-300",
    STALE_CACHE:"text-amber-300", MOCK_FALLBACK:"text-violet-300",
    CONFIGURATION_REQUIRED:"text-orange-300", UNAVAILABLE:"text-rose-300",
  };
  const warnings = notices(meta.warning);
  const errors = notices(meta.errorReason);
  return (
    <div className="mt-4 min-w-0 border-t border-white/7 pt-3 text-[11px] leading-5 text-slate-400">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className={`font-black ${statusTone[meta.status]}`}>{meta.status.replaceAll("_", " ")}</span>
      <span className="break-words">{meta.provider}</span>
      <span>ข้อมูล ณ {meta.marketTime ? <time dateTime={meta.marketTime}>{timeLabel(meta.marketTime)}</time> : "ไม่ทราบเวลา"} · เวลาไทย</span>
      </div>
      {errors.length ? <p className="mt-1 text-rose-300">ดึงข้อมูลล่าสุดไม่สำเร็จ · ดูเหตุผลด้านล่าง</p> : null}
      <details className="mt-1">
        <summary className="cursor-pointer hover:text-sky-200">แหล่งข้อมูลและเวลาอัปเดต{warnings.length ? ` · คำเตือน ${warnings.length} รายการ` : ""}</summary>
        <div className="mt-2 space-y-1 break-words rounded-lg bg-black/15 p-3">
          <p>{meta.sourceLabel}</p>
          <p>ดึงล่าสุด <time dateTime={meta.fetchedAt}>{timeLabel(meta.fetchedAt)}</time> เวลาไทย · อายุแคช {age(meta.cacheAgeMs)}</p>
          {warnings.map(warning=><p key={warning} className="text-amber-200">{warning}</p>)}
          {errors.map(error=><p key={error} className="text-rose-300">เหตุผล: {error}</p>)}
        </div>
      </details>
    </div>
  );
}
