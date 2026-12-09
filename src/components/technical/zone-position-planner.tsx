"use client";
import { useMemo, useState } from "react";
import { clientStore } from "../../lib/client-store";
import type { PriceZones } from "../../lib/price-zones";
import type { ZoneStatus, ZoneVerdict } from "../../lib/zone-assessment";
import { buildZonePosition, zonePlanLevels, POSITION_RULES } from "../../lib/zone-position";
import { PreTradeChecklist } from "./pre-trade-checklist";
import { useFxRate, useLocalData } from "../portfolio/use-portfolio";

type ReadyZones = Extract<PriceZones, { status: "ready" }>;
const money = (value: number) => `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: value < 1 ? 4 : 2 })}`;
const baht = (value: number) => `฿${Math.round(value).toLocaleString("th-TH")}`;

const STATUS_NOTE: Record<ZoneStatus, string> = {
  STUDY_ONLY: "โซนนี้ “ศึกษาเท่านั้น” — ตัวเลขด้านล่างใช้ฝึกคำนวณ ไม่ใช่แผนที่ควรทำตอนนี้",
  WAIT_CONFIRMATION: "โซนนี้ “รอยืนยัน” — คำนวณเตรียมไว้ได้ แต่ยังไม่ควรซื้อจนกว่าเงื่อนไขจะผ่าน",
  PLAN_ELIGIBLE: "โซนนี้ผ่านเช็กลิสต์ — ยังต้องตัดสินใจเองและยอมรับความเสี่ยงตามตัวเลขนี้",
};

export function ZonePositionPlanner({
  ticker,
  mode,
  zones,
  verdicts,
  stageText,
  overall = null,
}: {
  ticker: string;
  mode: "day" | "swing";
  zones: ReadyZones;
  verdicts: ZoneVerdict[];
  stageText?: string;
  overall?: ZoneStatus | null;
}) {
  const local = useLocalData();
  const fx = useFxRate();
  const [capitalEdit, setCapital] = useState<string | null>(null);
  const [rateEdit, setRate] = useState<string | null>(null);
  const capitalThb = capitalEdit ?? String(local.settings.capitalThb ?? 30_000);
  const usdThbRate = rateEdit ?? String(local.settings.usdThbRate || fx.rate || 34);
  const [riskPercent, setRisk] = useState<number>(local.settings.riskPercent ?? 1);
  const [zoneIndex, setZoneIndex] = useState(1);

  const persist = (next: { capitalThb?: number | null; usdThbRate?: number; riskPercent?: number }) => {
    clientStore.saveSettings(next);
  };
  const saveInputs = () => {
    const capital = Number(capitalThb), rate = Number(usdThbRate);
    if (capital > 0 && rate > 1) persist({ capitalThb: capital, usdThbRate: rate, riskPercent });
  };
  const applyLiveFx = () => {
    if (!fx.rate) return;
    setRate(String(fx.rate));
    persist({ usdThbRate: fx.rate });
  };

  const zone = zones.supports[zoneIndex - 1] ?? zones.supports[0];
  const verdict = verdicts.find((item) => item.index === zoneIndex) ?? verdicts[0];
  const plan = useMemo(() => {
    if (!zone) return null;
    const levels = zonePlanLevels(zone, zones.atr, zones.resistances, zones.referencePrice);
    return buildZonePosition({ capitalThb: Number(capitalThb), usdThbRate: Number(usdThbRate), riskPercent, entry: levels.entry, stop: levels.stop, target: levels.target, atr: zones.atr });
  }, [zone, zones, capitalThb, usdThbRate, riskPercent]);
  if (!zone || !verdict) return null;

  const input = "mt-1 w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-white";

  return <div className="rounded-xl border border-white/10 p-4">
    <p className="text-sm font-bold text-white">คำนวณขนาดไม้ ถ้าจะใช้โซนนี้</p>
    <p className="mt-1 text-xs leading-5 text-slate-400">ตั้งราคาซื้อที่ขอบบนของโซน (หรือราคาปัจจุบันถ้าต่ำกว่า) และจุดตัดขาดทุนใต้ขอบล่าง ¼ ATR จำนวนหุ้นจำกัดด้วยงบที่ยอมเสีย และเพดาน {POSITION_RULES.maxAllocationPercent}% ของงบลงทุนต่อหุ้นหนึ่งตัว</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-4">
      <label className="text-xs text-slate-400">ใช้โซน<select className={input} value={zoneIndex} onChange={(event) => setZoneIndex(Number(event.target.value))}>{zones.supports.map((item, index) => <option key={index} value={index + 1}>โซน {index + 1} · {money(item.low)}–{money(item.high)}</option>)}</select></label>
      <label className="text-xs text-slate-400">งบลงทุนอ้างอิง (บาท)<input className={input} inputMode="decimal" value={capitalThb} onChange={(event) => setCapital(event.target.value)} onBlur={saveInputs} /></label>
      <label className="text-xs text-slate-400">
        <span className="flex items-center justify-between gap-1">
          <span>USD/THB</span>
          {fx.rate ? <button type="button" onClick={applyLiveFx} className="text-[10px] text-sky-300 hover:underline">ล่าสุด ฿{fx.rate.toFixed(2)}</button> : null}
        </span>
        <input className={input} inputMode="decimal" value={usdThbRate} onChange={(event) => setRate(event.target.value)} onBlur={saveInputs} />
      </label>
      <label className="text-xs text-slate-400">ยอมเสียต่อรายการ<select className={input} value={riskPercent} onChange={(event) => { const value = Number(event.target.value); setRisk(value); persist({ riskPercent: value }); }}>{POSITION_RULES.riskChoices.map((value) => <option key={value} value={value}>{value}% ของงบ</option>)}</select></label>
    </div>
    <p className={`mt-3 rounded-lg p-2 text-xs ${verdict.status === "PLAN_ELIGIBLE" ? "bg-emerald-300/10 text-emerald-200" : verdict.status === "WAIT_CONFIRMATION" ? "bg-amber-300/10 text-amber-200" : "bg-rose-300/10 text-rose-200"}`}>{STATUS_NOTE[verdict.status]}</p>
    {!plan ? null : plan.status === "blocked" ? <p className="mt-3 text-sm text-amber-200">{plan.reason}</p> : <>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg bg-white/5 p-3"><p className="text-[11px] text-slate-400">จำนวนหุ้นที่วางแผนได้</p><p className="text-2xl font-bold text-white">{plan.shares.toLocaleString()} หุ้น</p><p className="text-[11px] text-slate-400">ถูกจำกัดโดย{plan.limitedBy === "RISK" ? "เงินที่ยอมเสีย" : `เพดาน ${POSITION_RULES.maxAllocationPercent}% ของงบ`}</p></div>
        <div className="rounded-lg bg-white/5 p-3"><p className="text-[11px] text-slate-400">ใช้เงิน</p><p className="text-lg font-bold text-white">{money(plan.positionUsd)}</p><p className="text-[11px] text-slate-400">≈ {baht(plan.positionThb)} · {plan.positionPctOfCapital}% ของงบ</p></div>
        <div className="rounded-lg bg-rose-300/10 p-3"><p className="text-[11px] text-rose-200">ถ้าชนจุดตัดขาดทุน เสียประมาณ</p><p className="text-lg font-bold text-rose-100">{money(plan.lossAtStopUsd)}</p><p className="text-[11px] text-rose-200">≈ {baht(plan.lossAtStopThb)} (งบที่ยอมเสีย {baht(plan.riskBudgetThb)})</p></div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-300 sm:grid-cols-4">
        <div><dt className="text-slate-500">ราคาซื้อ</dt><dd>{money(plan.entry)}</dd></div>
        <div><dt className="text-slate-500">จุดตัดขาดทุน</dt><dd>{money(plan.stop)} (−{plan.stopDistancePct}%)</dd></div>
        <div><dt className="text-slate-500">แนวต้านแรก</dt><dd>{plan.target === null ? "ไม่มี" : money(plan.target)}</dd></div>
        <div><dt className="text-slate-500">ผลตอบแทน/ความเสี่ยง</dt><dd>{plan.rewardRisk === null ? "—" : `${plan.rewardRisk} เท่า`}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-rose-200">ถ้าราคาเปิดกระโดดลงไปที่ {money(plan.gapPrice)} (ต่ำกว่าจุดตัด 1 ATR) จะเสียประมาณ {money(plan.gapLossUsd)} ≈ {baht(plan.gapLossThb)}</p>
      <ul className="mt-2 space-y-1 text-[11px] leading-5 text-slate-400">{plan.warnings.map((line) => <li key={line}>• {line}</li>)}<li>• ไม่รวมค่าธรรมเนียม ภาษี ส่วนต่างราคา และการเปลี่ยนแปลงค่าเงิน · ระบบไม่ส่งคำสั่งซื้อ</li></ul>
    </>}
    <PreTradeChecklist
      ticker={ticker}
      mode={mode}
      zoneIndex={zoneIndex}
      capitalThb={capitalThb}
      usdThbRate={usdThbRate}
      riskPercent={riskPercent}
      zoneStatus={verdict.status}
      overall={overall ?? verdict.status}
      stageText={stageText ?? "—"}
      plan={plan?.status === "ready" ? { shares: plan.shares, entry: plan.entry, stop: plan.stop, target: plan.target, lossAtStopThb: plan.lossAtStopThb, gapLossThb: plan.gapLossThb } : null}
    />
  </div>;
}
