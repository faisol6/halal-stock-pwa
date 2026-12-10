"use client";
import { useState } from "react";
import { clientStore } from "../../lib/client-store";
import { SEGMENT_CHECK, type HalalCheck } from "../../lib/halal-resolution";
import { useLocalData } from "../portfolio/use-portfolio";

const field = "mt-1 w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-white placeholder:text-slate-600";

/** Record the user's own Halal verification in browser storage, with 1-click links to Zoya / Musaffa / SEC. */
export function HalalReviewForm({ ticker, halal, onSaved, defaultOpen }: { ticker: string; halal: HalalCheck; onSaved: () => void; defaultOpen?: boolean }) {
  const local = useLocalData();
  const saved = local.halalReviews.find((item) => item.ticker === ticker) ?? null;
  const [verdict, setVerdict] = useState<"PASS" | "FAIL" | "">("");
  const [impure, setImpure] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const value = {
    verdict: verdict || saved?.verdict || "",
    impure: impure ?? (saved?.impureIncomePct === null || saved?.impureIncomePct === undefined ? "" : String(saved.impureIncomePct)),
    source: source ?? saved?.source ?? "",
    note: note ?? saved?.note ?? "",
  };

  const save = () => {
    if (value.verdict !== "PASS" && value.verdict !== "FAIL") return;
    setMessage(null);
    try {
      clientStore.saveHalalReview({
        ticker,
        verdict: value.verdict,
        impureIncomePct: value.impure === "" ? null : Number(value.impure),
        source: value.source,
        note: value.note,
        secPeriodAtReview: halal.currentPeriod,
      });
      setMessage({ ok: true, text: "บันทึกในอุปกรณ์นี้แล้ว — กำลังคำนวณเช็กลิสต์ใหม่" });
      onSaved();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" });
    }
  };

  const remove = () => {
    if (!window.confirm(`ลบผลตรวจ Halal ที่บันทึกไว้ของ ${ticker}?`)) return;
    clientStore.removeHalalReview(ticker);
    setVerdict(""); setImpure(""); setSource(""); setNote("");
    onSaved();
  };

  const manual = halal.manual;
  const encoded = encodeURIComponent(ticker);

  return <details className="rounded-xl border border-white/10 p-3" open={defaultOpen ?? (!halal.ready && halal.status !== "FAIL")}>
    <summary className="cursor-pointer text-sm font-bold text-white">บันทึกผล Halal ที่ตรวจเอง{manual ? ` · ${manual.verdict === "PASS" ? "ผ่าน" : "ไม่ผ่าน"} (${manual.reviewedAt.slice(0, 10)})` : ""}</summary>
    <div className="mt-2 space-y-1.5 text-xs leading-5 text-slate-300">
      <p>ผลจาก SEC ตอนนี้: <strong>{halal.status === "PASS" ? "ผ่าน" : halal.status === "FAIL" ? `ไม่ผ่าน (${halal.failed.join(", ")})` : halal.status === "REVIEW_REQUIRED" ? (halal.missing.includes(SEGMENT_CHECK) ? "เกณฑ์การเงินผ่านครบ · รอเทียบรายได้ธุรกิจย่อย" : `ข้อมูลไม่ครบ (${halal.missing.join(", ") || "บางรายการ"})`) : "ไม่มีข้อมูล"}</strong>{halal.currentPeriod ? ` · งวด ${halal.currentPeriod}` : ""}</p>
      {manual?.stale ? <p className="text-amber-200">⚠ {manual.staleReason}</p> : null}
      {manual?.conflict ? <p className="text-rose-200">⛔ ผลที่คุณบันทึกว่า “ผ่าน” ขัดกับตัวเลขจาก SEC — ระบบจึงไม่ใช้ ให้ตรวจทานอีกครั้ง</p> : null}
      <div className="flex flex-wrap gap-2 pt-1">
        <a href={`https://zoya.finance/stocks/${encoded.toLowerCase()}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-400/20">เปิดเช็กใน Zoya ↗</a>
        <a href={`https://musaffa.com/stock/${encoded}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-sky-400/30 bg-sky-400/10 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-400/20">เปิดเช็กใน Musaffa ↗</a>
        <a href={`https://www.sec.gov/edgar/search/#/q=${encoded}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10">งบ SEC EDGAR ↗</a>
      </div>
      <p className="text-slate-400">เก็บผลไว้เฉพาะในเบราว์เซอร์/มือถือเครื่องนี้ · ผลของคุณจะ<strong>ไม่</strong>ลบล้างผล “ไม่ผ่าน” จาก SEC และจะแจ้งให้ตรวจทานใหม่เมื่อมีงบงวดใหม่</p>
    </div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <div className="text-xs text-slate-400">ผลที่คุณตรวจ<div className="mt-1 flex gap-2">{(["PASS", "FAIL"] as const).map((item) => <button key={item} type="button" onClick={() => setVerdict(item)} aria-pressed={value.verdict === item} className={`flex-1 rounded-lg border px-3 py-2 text-sm ${value.verdict === item ? item === "PASS" ? "border-emerald-300/50 bg-emerald-300/15 text-emerald-100" : "border-rose-300/50 bg-rose-300/15 text-rose-100" : "border-white/10 text-slate-400"}`}>{item === "PASS" ? "ผ่าน" : "ไม่ผ่าน"}</button>)}</div></div>
      <label className="text-xs text-slate-400">% รายได้ที่ไม่ Halal (เกณฑ์ ≤5%)<input className={field} inputMode="decimal" placeholder={value.verdict === "PASS" ? "จำเป็นเมื่อผ่าน เช่น 1.2 (ไม่เกิน 5)" : "เช่น 1.2 — เว้นว่างได้ถ้าไม่ผ่าน"} value={value.impure} onChange={(e) => setImpure(e.target.value)} /></label>
      <label className="text-xs text-slate-400 sm:col-span-2">ตรวจจากแหล่งไหน (จำเป็น)<input className={field} placeholder="เช่น Zoya, Musaffa หรือ 10-Q งวดล่าสุด" value={value.source} onChange={(e) => setSource(e.target.value)} /></label>
      <label className="text-xs text-slate-400 sm:col-span-2">บันทึกเพิ่มเติม<input className={field} placeholder="ไม่บังคับ" value={value.note} onChange={(e) => setNote(e.target.value)} /></label>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" disabled={!value.verdict || value.source.trim().length < 5 || (value.verdict === "PASS" && (value.impure.trim() === "" || !(Number(value.impure) >= 0 && Number(value.impure) <= 5)))} onClick={save} className="rounded-lg bg-emerald-300 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40">บันทึกผลตรวจ</button>
      {saved ? <button type="button" onClick={remove} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-400">ลบผลที่บันทึก</button> : null}
      {message ? <span className={`text-xs ${message.ok ? "text-emerald-300" : "text-amber-300"}`}>{message.text}</span> : null}
    </div>
  </details>;
}
