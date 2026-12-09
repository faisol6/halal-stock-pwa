"use client";
import { useEffect, useState } from "react";
import type { MacroResponse } from "../../server/macro-service";

const sign = (v: number | null, digits = 1) => v === null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(digits)}`;

export function MacroPanel() {
  const [data, setData] = useState<MacroResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/live/macro", { signal: controller.signal })
      .then(async (r) => { if (!r.ok) throw new Error("ดึงตัวเลขเศรษฐกิจไม่สำเร็จ"); return r.json() as Promise<MacroResponse>; })
      .then(setData).catch((e) => { if (e.name !== "AbortError") setError(e instanceof Error ? e.message : "ดึงไม่สำเร็จ"); });
    return () => controller.abort();
  }, []);
  if (error) return <p className="text-sm text-amber-300">{error}</p>;
  if (!data) return <p className="text-sm text-slate-400">กำลังดึงตัวเลขจาก BLS…</p>;
  const v = data.view;
  if (!v) return <p className="text-sm text-amber-300">ดึงตัวเลขจาก BLS ไม่ได้รอบนี้ ({data.meta.errorReason ?? data.meta.status}) — ดูที่ <a className="underline" href={data.source} target="_blank" rel="noopener noreferrer">bls.gov</a></p>;
  const inf = v.inflation, jobs = v.jobs;
  const maxChange = Math.max(1, ...(jobs?.trend ?? []).map((t) => Math.abs(t.changeK ?? 0)));
  return <div className="space-y-4">
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <div className={`rounded-xl border p-3 ${inf?.headlineYoY != null && inf.headlineYoY > 2.5 ? "border-amber-300/30 bg-amber-300/10" : "border-white/10 bg-white/5"}`}><p className="text-[11px] text-slate-400">เงินเฟ้อ 12 เดือน (CPI)</p><p className="text-xl font-bold text-white">{inf?.headlineYoY != null ? `${inf.headlineYoY}%` : "—"}</p><p className="text-[11px] text-slate-400">{inf ? `${inf.month} · ${inf.vsTarget}` : ""}</p></div>
      <div className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-[11px] text-slate-400">เงินเฟ้อพื้นฐาน</p><p className="text-xl font-bold text-white">{inf?.coreYoY != null ? `${inf.coreYoY}%` : "—"}</p><p className="text-[11px] text-slate-400">ไม่รวมอาหารและพลังงาน · เดือนล่าสุดเทียบเดือนก่อน {inf?.monthOnMonth != null ? `${sign(inf.monthOnMonth, 2)}%` : "—"}</p></div>
      <div className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-[11px] text-slate-400">การจ้างงานนอกภาคเกษตร</p><p className="text-xl font-bold text-white">{jobs?.payrollChangeK != null ? `${sign(jobs.payrollChangeK, 0)} พัน` : "—"}</p><p className="text-[11px] text-slate-400">{jobs ? `${jobs.month} · เฉลี่ย 3 เดือน ${jobs.avg3mK != null ? `${sign(jobs.avg3mK, 0)} พัน` : "—"}` : ""}</p></div>
      <div className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-[11px] text-slate-400">อัตราว่างงาน</p><p className="text-xl font-bold text-white">{jobs?.unemployment != null ? `${jobs.unemployment}%` : "—"}</p><p className="text-[11px] text-slate-400">{jobs?.unemploymentChange != null ? `${sign(jobs.unemploymentChange)} จากเดือนก่อน` : ""}</p></div>
    </div>
    {inf?.gapNote ? <p className="text-xs text-amber-200">⚠ {inf.gapNote}</p> : null}
    <ul className="space-y-1 text-sm leading-6 text-slate-200">{v.reading.map((line) => <li key={line}>• {line}</li>)}</ul>

    {inf ? <div><p className="text-xs font-bold text-slate-300">เงินเฟ้อ 12 เดือนย้อนหลัง</p><div className="mt-1 flex flex-wrap gap-1">{inf.trend.map((t) => <span key={t.month} className={`rounded px-2 py-1 text-[11px] ${t.yoy == null ? "bg-white/5 text-slate-500" : t.yoy > 2.5 ? "bg-amber-300/15 text-amber-100" : "bg-white/10 text-slate-200"}`}>{t.month} {t.yoy == null ? "ไม่มีข้อมูล" : `${t.yoy}%`}</span>)}</div></div> : null}
    {jobs ? <div><p className="text-xs font-bold text-slate-300">การจ้างงานเพิ่ม/ลดรายเดือน (พันตำแหน่ง · แท่งแดง = ลดลง)</p><div className="mt-2 flex h-24 items-end gap-1">{jobs.trend.map((t) => <div key={t.month} className="flex flex-1 flex-col items-center gap-1" title={`${t.month}: ${t.changeK ?? "—"} พัน · ว่างงาน ${t.rate ?? "—"}%`}><span className={`text-[9px] ${t.changeK != null && t.changeK < 0 ? "text-rose-300" : "text-slate-400"}`}>{t.changeK == null ? "—" : sign(t.changeK, 0)}</span><div className={`w-full rounded-t ${t.changeK != null && t.changeK < 0 ? "bg-rose-400/70" : "bg-sky-400/70"}`} style={{ height: `${Math.max(2, Math.abs(t.changeK ?? 0) / maxChange * 64)}px` }} /><span className="text-[9px] text-slate-500">{t.month.split(" ")[0]}</span></div>)}</div></div> : null}

    <div className="rounded-xl border border-white/10 p-3 text-xs"><p className="font-bold text-slate-200">ประกาศครั้งถัดไป (ประมาณการ)</p>
      <ul className="mt-1 space-y-1 text-slate-300">{v.nextReleases.map((r) => <li key={r.name}>• {r.name}: {r.estimate} <span className="text-slate-500">— {r.basis}</span></li>)}</ul>
      <p className="mt-1 text-[11px] text-slate-500">เว็บ BLS ไม่อนุญาตให้ระบบอ่านปฏิทินอัตโนมัติ วันที่จึงเป็นการประมาณจากรอบปกติ — ตรวจวันจริงที่ <a className="underline" href="https://www.bls.gov/schedule/" target="_blank" rel="noopener noreferrer">bls.gov/schedule</a> · วันประกาศราคาหุ้นมักแกว่งแรง</p>
    </div>
    <details className="text-xs leading-6 text-slate-400"><summary className="cursor-pointer text-slate-300">ตัวเลขเหล่านี้เกี่ยวกับหุ้นอย่างไร (ตามตำรา)</summary>
      <ul className="mt-1 space-y-1">
        <li>• <strong>เงินเฟ้อสูงกว่าเป้า</strong> → Fed มีแนวโน้มคงหรือขึ้นดอกเบี้ย มักกดดันหุ้นเติบโต</li>
        <li>• <strong>การจ้างงานแข็งแรงมาก</strong> → เศรษฐกิจดี แต่ก็ลดเหตุผลที่ Fed จะลดดอกเบี้ย · <strong>อ่อนแอมาก</strong> → อาจลดดอกเบี้ย แต่สะท้อนเศรษฐกิจชะลอ</li>
        <li>• ราคาหุ้นวันประกาศขึ้นกับว่าตัวเลข<em>ต่างจากที่ตลาดคาด</em>แค่ไหน ระบบไม่มีตัวเลขคาดการณ์ของตลาด จึงไม่บอกว่าดีหรือแย่กว่าคาด</li>
      </ul>
    </details>
    <p className="text-[11px] text-slate-500">ที่มา: BLS data API (CUUR0000SA0, CUUR0000SA0L1E, CUSR0000SA0, CES0000000001, LNS14000000) · {data.meta.status} · อัปเดตทุก 12 ชั่วโมง</p>
  </div>;
}
