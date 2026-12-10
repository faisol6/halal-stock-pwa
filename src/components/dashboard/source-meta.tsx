import type { DataSourceMeta } from "../../types/data-source";

const age = (ms:number) => ms < 60_000 ? `${Math.round(ms/1000)}s` : ms < 3_600_000 ? `${Math.round(ms/60_000)}m` : `${Math.round(ms/3_600_000)}h`;
const notices = (value:string|null) => [...new Set((value ?? "").split("|").map(item=>item.trim()).filter(Boolean))];
const timeLabel = (value:string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("th-TH", {timeZone:"Asia/Bangkok"}) : "ไม่ทราบเวลา";

export function SourceMeta({ meta }: { meta: DataSourceMeta }) {
  const statusTone: Record<DataSourceMeta["status"], string> = {
    LIVE: "text-emerald-400",
    FRESH_CACHE: "text-emerald-300/90",
    DELAYED: "text-slate-400",
    STALE_CACHE: "text-amber-300",
    MOCK_FALLBACK: "text-amber-300",
    CONFIGURATION_REQUIRED: "text-amber-300",
    UNAVAILABLE: "text-rose-300",
  };
  const warnings = notices(meta.warning);
  const errors = notices(meta.errorReason);
  const shortTime = meta.marketTime && Number.isFinite(Date.parse(meta.marketTime))
    ? new Date(meta.marketTime).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" })
    : null;
  return (
    <details className="mt-3 border-t border-white/[.06] pt-2.5 text-[11px] text-slate-500">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-0.5 hover:text-slate-300 [&::-webkit-details-marker]:hidden">
        <span className={`font-semibold ${statusTone[meta.status]}`}>{meta.status.replaceAll("_", " ")}</span>
        <span>·</span>
        <span className="truncate">{meta.provider}</span>
        {shortTime ? <span>· {shortTime} น.</span> : null}
        {errors.length ? <span className="text-rose-300">· ดึงไม่สำเร็จ</span> : null}
        <span className="ml-auto text-[10px] text-slate-600">รายละเอียด ▾</span>
      </summary>
      <div className="mt-2 space-y-1 break-words rounded-lg bg-[#070a0f]/70 p-2.5 text-[11px] text-slate-400">
        <p>{meta.sourceLabel}</p>
        <p>
          ข้อมูล ณ {meta.marketTime ? <time dateTime={meta.marketTime}>{timeLabel(meta.marketTime)}</time> : "ไม่ทราบเวลา"} · ดึงล่าสุด{" "}
          <time dateTime={meta.fetchedAt}>{timeLabel(meta.fetchedAt)}</time> (อายุแคช {age(meta.cacheAgeMs)})
        </p>
        {warnings.map((warning) => <p key={warning} className="text-amber-200/90">{warning}</p>)}
        {errors.map((error) => <p key={error} className="text-rose-300">เหตุผล: {error}</p>)}
      </div>
    </details>
  );
}
