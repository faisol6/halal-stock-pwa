import type { HalalAssessment, HalalCriterion } from "../../lib/halal";
import { StatusBadge } from "../ui/status-badge";

const statusMeta = {
  PASS: { label: "ผ่าน", tone: "positive" as const, icon: "✓" },
  FAIL: { label: "ไม่ผ่าน", tone: "negative" as const, icon: "×" },
  REVIEW_REQUIRED: { label: "ต้องตรวจเพิ่ม", tone: "warning" as const, icon: "!" },
};

function Criterion({ criterion }: { criterion: HalalCriterion }) {
  const meta = statusMeta[criterion.status];
  const ratio = typeof criterion.value === "number"
    ? `${criterion.value.toFixed(1)}% · เกณฑ์ ≤ ${criterion.threshold?.toFixed(0)}%`
    : criterion.key === "businessActivity" ? String(criterion.value ?? "").split(";")[0] : "ข้อมูลไม่ครบ";
  return (
    <details className="group rounded-xl border border-white/7 bg-[#0b0f16] open:border-white/12">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3.5">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-200">{criterion.label}</span>
          <span className="mt-1 block truncate text-[11px] text-slate-500">{ratio}</span>
        </span>
        {criterion.informational ? <span className="shrink-0 whitespace-nowrap rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">ไม่ใช้ตัดสิน</span> : <StatusBadge tone={meta.tone}>{meta.icon} {meta.label}</StatusBadge>}
      </summary>
      <div className="border-t border-white/7 px-3.5 py-3 text-xs leading-5 text-slate-400">
        <p>{criterion.explanation}</p>
        <p className="mt-2 text-slate-500">งวด: {criterion.period}</p>
        <p className="break-all text-slate-500">ที่มา: {criterion.source}</p>
      </div>
    </details>
  );
}

export function HalalStatusPanel({ assessment }: { assessment: HalalAssessment }) {
  const overall = statusMeta[assessment.status];
  const gates = assessment.criteria.filter((item) => !item.informational);
  const extra = assessment.criteria.filter((item) => item.informational);
  return (
    <div>
      <div className="flex flex-col gap-3 rounded-xl border border-white/7 bg-white/[0.025] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">ผลคัดกรองเบื้องต้น</p>
            <div className="sm:hidden"><StatusBadge tone={overall.tone}>{overall.icon} {overall.label}</StatusBadge></div>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-slate-300">{assessment.standard}</p>
        </div>
        <div className="hidden sm:block"><StatusBadge tone={overall.tone}>{overall.icon} {overall.label}</StatusBadge></div>
      </div>

      <p className="mt-3 text-xs font-semibold text-slate-300">เกณฑ์ที่ใช้ตัดสิน ({gates.length} ข้อ — ต้องผ่านทุกข้อ)</p>
      <div className="mt-2 space-y-2">{gates.map((criterion) => <Criterion key={criterion.key} criterion={criterion} />)}</div>
      {extra.length ? <>
        <p className="mt-3 text-xs font-semibold text-slate-400">ข้อมูลประกอบ (ไม่ใช้ตัดสิน)</p>
        <div className="mt-2 space-y-2">{extra.map((criterion) => <Criterion key={criterion.key} criterion={criterion} />)}</div>
      </> : null}

      <p className="mt-4 rounded-xl border border-amber-400/12 bg-amber-400/[0.045] p-3 text-[11px] leading-5 text-amber-100/70">
        {assessment.disclaimer} · เกณฑ์ 30%/30%/5% มาจากบทสรุปของผู้ให้บริการคัดกรองหลายราย ระบบนี้ยังไม่ได้อ่านข้อความต้นฉบับของมาตรฐาน AAOIFI และแต่ละผู้ให้บริการอาจคำนวณต่างกัน (เช่น ใช้มูลค่าตลาดเฉลี่ยช่วงต่างกัน) ผลจึงอาจไม่ตรงกับแอปอื่น
      </p>
    </div>
  );
}
