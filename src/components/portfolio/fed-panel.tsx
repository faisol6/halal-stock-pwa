"use client";
import { useEffect, useState } from "react";
import type { FedResponse } from "../../server/fed-service";
import type { FedAction, FedLevel, ReactionStats } from "../../lib/fed";
import { formatRange, meetingDates } from "../../lib/fed";

type Tone = "good" | "warn" | "bad" | "neutral";
const TONE: Record<Tone, string> = { good: "border-emerald-300/30 bg-emerald-300/10", warn: "border-amber-300/30 bg-amber-300/10", bad: "border-rose-300/30 bg-rose-300/10", neutral: "border-white/10 bg-white/5" };
const LEVEL_TONE: Record<FedLevel, Tone> = { TODAY: "bad", IMMINENT: "bad", SOON: "warn", CLEAR: "good", UNKNOWN: "warn" };
const ACTION: Record<FedAction, { label: string; tone: string }> = {
  HOLD: { label: "คงไว้", tone: "bg-white/10 text-slate-200" },
  CUT: { label: "ลด", tone: "bg-emerald-300/20 text-emerald-100" },
  RAISE: { label: "ขึ้น", tone: "bg-rose-300/20 text-rose-100" },
};
const thai = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
const pct = (v: number | null, sign = true) => v === null ? "—" : `${sign && v > 0 ? "+" : ""}${v.toFixed(2)}%`;

/** Plain reading of the stats, without claiming what the market expects next. */
function readStats(s: ReactionStats) {
  const louder = s.avgAbsMovePct > s.normalAbsMovePct * 1.3;
  return `${s.samples} ครั้งที่ผ่านมา ${s.symbol} ปิดบวก ${s.up} ครั้ง ลบ ${s.down} ครั้ง · ${louder ? "วันประกาศแกว่งแรงกว่าวันปกติ" : "โดยเฉลี่ยวันประกาศไม่ได้แกว่งแรงกว่าวันปกติ"} (${s.avgAbsMovePct.toFixed(2)}% เทียบ ${s.normalAbsMovePct.toFixed(2)}%) แต่บางครั้งแกว่งถึง ${s.maxAbsMovePct.toFixed(2)}%`;
}

export function FedPanel() {
  const [data, setData] = useState<FedResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/live/fed", { signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error("ดึงข้อมูล Fed ไม่สำเร็จ"); return response.json() as Promise<FedResponse>; })
      .then((body) => { setData(body); setError(null); })
      .catch((e) => { if (e.name !== "AbortError") setError(e instanceof Error ? e.message : "ดึงข้อมูล Fed ไม่สำเร็จ"); });
    return () => controller.abort();
  }, [revision]);

  if (error && !data) return <div className="text-sm text-amber-300">{error} <button onClick={() => setRevision((n) => n + 1)} className="ml-2 underline">ลองใหม่</button></div>;
  if (!data) return <p className="text-sm text-slate-400">กำลังอ่านปฏิทินและแถลงการณ์จากเว็บไซต์ Fed… (ครั้งแรกอาจใช้เวลาราว 20 วินาที)</p>;
  const o = data.outlook;
  if (!o) return <p className="text-sm text-amber-300">อ่านข้อมูลจากเว็บไซต์ Fed ไม่ได้รอบนี้ — เช็กปฏิทินเองที่ <a className="underline" href={data.sources.calendar} target="_blank" rel="noopener noreferrer">federalreserve.gov</a></p>;
  const last = o.last;
  const path = o.decisions.slice(-12);

  return <div className="space-y-4">
    <div className="grid gap-2 sm:grid-cols-3">
      <div className={`rounded-xl border p-3 ${TONE.neutral}`}><p className="text-[11px] text-slate-400">ดอกเบี้ยนโยบายตอนนี้</p><p className="text-xl font-bold text-white">{o.current ? formatRange(o.current.lower, o.current.upper) : "—"}</p><p className="text-[11px] text-slate-400">{o.current ? `ระดับนี้ตั้งแต่ ${thai(o.current.since)}` : ""}</p></div>
      <div className={`rounded-xl border p-3 ${TONE[LEVEL_TONE[o.level]]}`}><p className="text-[11px] text-slate-400">ประชุมครั้งถัดไป</p><p className="text-xl font-bold text-white">{o.next ? (o.level === "TODAY" ? "วันนี้" : `อีก ${o.next.daysUntil} วัน`) : "ไม่ทราบ"}</p><p className="text-[11px] text-slate-300">{o.next ? `${meetingDates(o.next.start, o.next.end)}${o.next.sep ? " · มีประกาศคาดการณ์เศรษฐกิจ" : ""}` : ""}</p></div>
      <div className={`rounded-xl border p-3 ${TONE.neutral}`}><p className="text-[11px] text-slate-400">ทิศทาง</p><p className="text-sm font-bold leading-5 text-white">{o.trend.label}</p><p className="text-[11px] text-slate-400">12 เดือน: ลด {o.trend.cuts12m} ครั้ง · ขึ้น {o.trend.hikes12m} ครั้ง</p></div>
    </div>
    <p className={`rounded-lg border p-2 text-sm leading-6 ${TONE[LEVEL_TONE[o.level]]} text-slate-100`}>{o.message}</p>

    {last ? <div className="rounded-xl border border-white/10 p-3 text-sm">
      <p className="text-[11px] text-slate-400">ผลประชุมล่าสุด</p>
      <p className="mt-1 text-white"><strong>{thai(last.date)}</strong> · <span className={`rounded px-1.5 py-0.5 text-xs ${ACTION[last.action].tone}`}>{ACTION[last.action].label}{last.changeBp ? ` ${Math.abs(last.changeBp / 100).toFixed(2)}%` : ""}</span> ที่ {formatRange(last.lower, last.upper)}{last.votesFor !== null ? ` · โหวต ${last.votesFor}–${last.votesAgainst ?? 0}` : ""}</p>
      {last.dissents.length ? <ul className="mt-1 space-y-0.5 text-xs text-slate-300">{last.dissents.map((d) => <li key={d.text}>• ค้าน: {d.text.split(":")[0]} — {d.preferred === "RAISE" ? "อยากขึ้นดอกเบี้ย" : d.preferred === "CUT" ? "อยากลดดอกเบี้ย" : "อยากให้คงไว้"}</li>)}</ul> : <p className="mt-1 text-xs text-slate-400">ไม่มีกรรมการโหวตค้าน</p>}
      {o.pressure ? <p className="mt-2 text-xs text-amber-200">{o.pressure}</p> : null}
      <a href={last.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs text-sky-200 underline-offset-2 hover:underline">อ่านแถลงการณ์ต้นฉบับ ↗</a>
    </div> : null}

    {path.length ? <div><p className="text-sm font-bold text-white">เส้นทางดอกเบี้ย {path.length} ประชุมล่าสุด</p>
      <div className="mt-2 flex flex-wrap gap-1.5">{path.map((d) => <span key={d.date} title={d.url} className={`rounded-lg px-2 py-1 text-[11px] ${ACTION[d.action].tone}`}>{thai(d.date)} · {ACTION[d.action].label}{d.changeBp ? ` ${Math.abs(d.changeBp / 100).toFixed(2)}` : ""} · {d.upper.toFixed(2)}%</span>)}</div>
    </div> : null}

    {data.stats.length ? <div><p className="text-sm font-bold text-white">ตลาดขยับอย่างไรในวันประกาศผลที่ผ่านมา</p>
      <div className="mt-2 grid gap-2 md:grid-cols-2">{data.stats.map((s) => <div key={s.symbol} className="rounded-xl border border-white/10 p-3 text-xs text-slate-300">
        <p className="text-sm font-bold text-white">{s.symbol} <span className="text-xs font-normal text-slate-400">({s.symbol === "SPY" ? "หุ้นใหญ่ทั้งตลาด" : "หุ้นเทคโนโลยี"})</span></p>
        <p className="mt-1 leading-5">{readStats(s)}</p>
        <p className="mt-1">5 วันทำการหลังประกาศ เฉลี่ย {pct(s.avgWeekAfterPct)} · {s.byAction.map((a) => `ตอน${ACTION[a.action].label} (${a.samples} ครั้ง) วันประกาศเฉลี่ย ${pct(a.avgMovePct)}`).join(" · ")}</p>
        <details className="mt-1 text-slate-400"><summary className="cursor-pointer">ดูรายครั้ง</summary><ul className="mt-1 space-y-0.5">{s.rows.map((r) => <li key={r.date}>{thai(r.date)} · {ACTION[r.action].label} · วันนั้น {pct(r.movePct)} · 5 วันถัดมา {pct(r.weekAfterPct)}</li>)}</ul></details>
      </div>)}</div>
      <p className="mt-1 text-[11px] text-slate-500">นับจากราคาปิดวันประกาศเทียบวันก่อนหน้า (ข้อมูลย้อนหลังราว 2 ปี) · ตัวอย่างน้อย และอดีตไม่รับประกันอนาคต</p>
    </div> : null}

    <details className="rounded-xl border border-white/10 p-3 text-xs leading-6 text-slate-300">
      <summary className="cursor-pointer text-sm font-bold text-white">ดอกเบี้ยกระทบหุ้นอย่างไร (ตามตำรา) และทำไมระบบไม่บอกว่า “ตลาดรับรู้แล้ว”</summary>
      <ul className="mt-2 space-y-1.5">
        <li>• <strong>ดอกเบี้ยขึ้น</strong> → ต้นทุนกู้เงินสูงขึ้น มูลค่ากำไรในอนาคตถูกลดทอน หุ้นเติบโตและบริษัทที่มีหนี้มากมักถูกกดดัน</li>
        <li>• <strong>ดอกเบี้ยลด</strong> → มักช่วยหุ้น แต่ถ้า Fed ลดเพราะเศรษฐกิจกำลังแย่ หุ้นก็ลงได้</li>
        <li>• <strong>วันประกาศ</strong> → ราคามักขยับตามว่าผลและคำพูดของประธาน Fed <em>ต่างจากที่ตลาดคาดไว้</em>แค่ไหน ไม่ใช่ตามว่าขึ้นหรือลด — จึงมีบ่อยครั้งที่ Fed ขึ้นดอกเบี้ยแล้วหุ้นบวก หรือลดแล้วหุ้นลง (ดูตัวเลขด้านบน)</li>
        <li>• <strong>มุม Halal</strong> → หุ้นที่ผ่านเกณฑ์หนี้ไม่เกิน 30% ของสินทรัพย์ มักได้รับผลจากต้นทุนดอกเบี้ยน้อยกว่าบริษัทหนี้สูง แต่ราคาก็ยังลงตามตลาดได้</li>
        <li>• <strong>ทำไมไม่บอกว่า “ตลาดรับรู้แล้ว”</strong> → ต้องใช้ความน่าจะเป็นที่ตลาดคาดจากราคาสัญญาซื้อขายล่วงหน้า (เช่น CME FedWatch) ซึ่งระบบนี้ไม่มีแหล่งฟรีที่ตรวจสอบได้ การเดาแล้วผิดจะทำให้พลาดหนัก ระบบจึงแสดงเฉพาะข้อเท็จจริงและสถิติจริง</li>
      </ul>
    </details>
    <p className="text-[11px] text-slate-500">แหล่งข้อมูล: <a className="underline" href={data.sources.calendar} target="_blank" rel="noopener noreferrer">ปฏิทิน FOMC</a> และแถลงการณ์แต่ละครั้งจาก federalreserve.gov · {data.meta.status}{data.meta.warning ? ` · ${data.meta.warning}` : ""} · <button onClick={() => setRevision((n) => n + 1)} className="underline">อัปเดต</button></p>
  </div>;
}
