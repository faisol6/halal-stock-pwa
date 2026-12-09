import { MOMENTUM_RULES, type MomentumSummary } from "../../lib/momentum-bars";

const when = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });

/** The latest unusually strong candle, and how many there were recently. */
export function MomentumCard({ summary }: { summary: MomentumSummary }) {
  const latest = summary.latest;
  const tone = latest?.direction === "UP" ? "text-emerald-300" : "text-rose-300";
  return <div className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="text-sm font-bold text-white">แท่งโมเมนตัม</p>
        <p className="text-[11px] text-slate-400">ตัวแท่ง ≥ {MOMENTUM_RULES.minAtrMultiple}× ระยะแกว่งปกติ (ATR{MOMENTUM_RULES.atrPeriod}) · ⚡ บนกราฟ</p>
      </div>
      <span className="rounded-full bg-amber-300/15 px-2 py-1 text-[11px] font-bold text-amber-200">{summary.recentCount} แท่งใน {summary.recentWindow} แท่งล่าสุด</span>
    </div>
    {latest ? <>
      <p className={`mt-3 text-2xl font-bold ${tone}`}>⚡ {latest.direction === "UP" ? "แรงซื้อ" : "แรงขาย"} {latest.atrMultiple}× ATR</p>
      <p className="text-[11px] text-slate-400">แท่งล่าสุดที่เข้าเกณฑ์ · {summary.barsAgo === 0 ? "แท่งปิดล่าสุด" : `${summary.barsAgo} แท่งก่อน`} ({when(latest.date)}) · {latest.changePct > 0 ? "+" : ""}{latest.changePct}%{latest.volumeMultiple !== null ? ` · ปริมาณซื้อขาย ${latest.volumeMultiple}× ค่าเฉลี่ย` : ""}</p>
      {summary.recentCount ? <p className="mt-2 text-xs text-slate-300">ช่วงหลัง: ขึ้นแรง {summary.upCount} · ลงแรง {summary.downCount} {summary.downCount > summary.upCount ? "— ฝั่งขายคุมจังหวะแรง ๆ" : summary.upCount > summary.downCount ? "— ฝั่งซื้อคุมจังหวะแรง ๆ" : ""}</p> : null}
    </> : <p className="mt-3 text-sm text-slate-400">ไม่มีแท่งที่วิ่งแรงผิดปกติในกราฟช่วงนี้</p>}
    <p className="mt-2 text-[10px] leading-4 text-slate-500">แท่งแบบนี้มักเกิดตอนมีข่าว งบ หรือคำสั่งซื้อขายก้อนใหญ่ — ให้ไปดูข่าววันนั้นประกอบ · ราคาปิดของแท่งนี้มักเป็นแนวรับ/ต้านระยะสั้น · ไม่ใช่สัญญาณซื้อขายเอง</p>
  </div>;
}
