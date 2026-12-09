"use client";
import { useState } from "react";
import { clientStore } from "../../lib/client-store";
import { PRE_TRADE_CHECKS, type PreTradeCheckKey, type PreTradeRecord } from "../../types/pre-trade";
import { useLocalData } from "../portfolio/use-portfolio";

const STATUS_TEXT: Record<string, string> = { STUDY_ONLY: "ศึกษาเท่านั้น", WAIT_CONFIRMATION: "รอยืนยัน", PLAN_ELIGIBLE: "ผ่านเช็กลิสต์", UNAVAILABLE: "ไม่มีข้อมูล" };
const keys = Object.keys(PRE_TRADE_CHECKS) as PreTradeCheckKey[];
const emptyChecks = () => Object.fromEntries(keys.map((key) => [key, false])) as Record<PreTradeCheckKey, boolean>;

export function PreTradeChecklist({
  ticker,
  mode,
  zoneIndex,
  capitalThb,
  usdThbRate,
  riskPercent,
  zoneStatus,
  overall,
  stageText,
  plan,
}: {
  ticker: string;
  mode: "day" | "swing";
  zoneIndex: number;
  capitalThb: string;
  usdThbRate: string;
  riskPercent: number;
  zoneStatus: string;
  overall: string;
  stageText: string;
  plan: { shares: number; entry: number; stop: number; target: number | null; lossAtStopThb: number; gapLossThb: number } | null;
}) {
  const local = useLocalData();
  const records = local.checklists.filter((item) => item.symbol === ticker);
  const [checks, setChecks] = useState(emptyChecks);
  const [reason, setReason] = useState("");
  const [wrongIf, setWrongIf] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const ready = keys.every((key) => checks[key]) && reason.trim().length >= 10 && wrongIf.trim().length >= 10;

  const save = () => {
    setMessage(null);
    const record: PreTradeRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      symbol: ticker,
      mode,
      zoneIndex,
      createdAt: new Date().toISOString(),
      capitalThb: Number(capitalThb) || 0,
      usdThbRate: Number(usdThbRate) || 34,
      riskPercent,
      checks: { ...checks },
      reason: reason.trim().slice(0, 600),
      wrongIf: wrongIf.trim().slice(0, 600),
      snapshot: {
        evaluatedAt: new Date().toISOString(),
        overall,
        zoneStatus,
        zone: null,
        stage: stageText,
        news: "—",
        earnings: "—",
        halal: overall === "PLAN_ELIGIBLE" ? "ผ่าน" : "ต้องตรวจเพิ่ม",
        plan,
        blockers: [],
        cautions: [],
      },
    };
    clientStore.addChecklist(record);
    setChecks(emptyChecks());
    setReason("");
    setWrongIf("");
    setMessage({ tone: "ok", text: `บันทึกในอุปกรณ์นี้แล้ว · สถานะ: ${STATUS_TEXT[zoneStatus] ?? zoneStatus}` });
  };

  const field = "mt-1 w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-white placeholder:text-slate-600";

  return <details className="mt-4 rounded-xl border border-white/10 p-3">
    <summary className="cursor-pointer text-sm font-bold text-white">เช็กลิสต์ก่อนซื้อ · บันทึกเหตุผลไว้ทบทวน {records.length ? `(${records.length} รายการของ ${ticker})` : ""}</summary>
    <p className="mt-2 text-xs leading-5 text-slate-400">ติ๊กได้เฉพาะสิ่งที่ทำแล้วจริง เก็บไว้เฉพาะในอุปกรณ์นี้เพื่อย้อนดูเหตุผลที่วางแผน — ไม่มีการส่งคำสั่งซื้อ</p>
    <div className="mt-3 space-y-2">{keys.map((key) => <label key={key} className="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" className="mt-1" checked={checks[key]} onChange={(event) => setChecks((current) => ({ ...current, [key]: event.target.checked }))} />{PRE_TRADE_CHECKS[key]}</label>)}</div>
    <label className="mt-3 block text-xs text-slate-400">ซื้อเพราะอะไร (อย่างน้อย 10 ตัวอักษร)<textarea className={field} rows={2} maxLength={600} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="เช่น Stage 2 ยืนยันแล้ว ราคาแตะโซน 1 แล้วปิดกลับขึ้นพร้อม volume" /></label>
    <label className="mt-3 block text-xs text-slate-400">อะไรจะบอกว่าคิดผิด (อย่างน้อย 10 ตัวอักษร)<textarea className={field} rows={2} maxLength={600} value={wrongIf} onChange={(event) => setWrongIf(event.target.value)} placeholder="เช่น ราคาปิดต่ำกว่าจุดตัดขาดทุน หรือปิดรายสัปดาห์ใต้เส้น 30 สัปดาห์" /></label>
    <button type="button" onClick={save} disabled={!ready} className="mt-3 rounded-lg border border-sky-300/40 px-4 py-2 text-sm text-sky-100 disabled:cursor-not-allowed disabled:opacity-40">บันทึกเช็กลิสต์</button>
    {!ready ? <p className="mt-2 text-[11px] text-slate-500">ต้องติ๊กครบทุกข้อและเขียนทั้งสองช่องก่อนบันทึก</p> : null}
    {message ? <p className={`mt-2 text-xs ${message.tone === "ok" ? "text-emerald-300" : "text-amber-300"}`}>{message.text}</p> : null}
    {records.length ? <ul className="mt-4 space-y-2 text-xs">{records.slice(0, 5).map((record) => <li key={record.id} className="rounded-lg bg-white/5 p-2 text-slate-300">
      <p className="text-slate-400">{new Date(record.createdAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })} · โซน {record.zoneIndex} · {STATUS_TEXT[record.snapshot.zoneStatus] ?? record.snapshot.zoneStatus} · {record.snapshot.stage}</p>
      {record.snapshot.plan ? <p>แผน {record.snapshot.plan.shares} หุ้น · ซื้อ ${record.snapshot.plan.entry} · ตัด ${record.snapshot.plan.stop} · เสียได้ราว ฿{Math.round(record.snapshot.plan.lossAtStopThb).toLocaleString("th-TH")}</p> : null}
      <p className="mt-1">เหตุผล: {record.reason}</p><p>ผิดถ้า: {record.wrongIf}</p>
    </li>)}</ul> : null}
  </details>;
}
