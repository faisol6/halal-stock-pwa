import { CHANNEL_NAME, CHANNEL_QUALITY, describeChannel, type TrendChannel } from "../../lib/trend-channel";

const TONE = { UP: "bg-emerald-400/15 text-emerald-200", DOWN: "bg-rose-400/15 text-rose-200", FLAT: "bg-white/10 text-slate-200" } as const;
const money = (value: number) => `$${value.toFixed(value < 1 ? 4 : 2)}`;

/** Where the last close sits inside the regression channel, with the three edge prices. */
export function ChannelCard({ channel, barLabel }: { channel: TrendChannel; barLabel: string }) {
  const [headline, ...notes] = describeChannel(channel);
  const p = channel.positionPct;
  const color = p >= 80 ? "text-rose-300" : p <= 20 ? "text-emerald-300" : "text-violet-200";
  const edges = [
    { label: "ขอบล่าง", price: channel.lowerEnd, note: `ห่าง ${channel.toLowerPct}%`, tone: "text-emerald-300" },
    { label: "กลางกรอบ", price: channel.midEnd, note: `${channel.close >= channel.midEnd ? "+" : ""}${((channel.close - channel.midEnd) / channel.midEnd * 100).toFixed(1)}% จากราคา`, tone: "text-slate-100" },
    { label: "ขอบบน", price: channel.upperEnd, note: `ห่าง ${channel.toUpperPct}%`, tone: "text-rose-300" },
  ];
  return <div className="rounded-xl border border-violet-300/20 bg-violet-400/5 p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="text-sm font-bold text-white">กรอบแนวโน้ม (Channel)</p>
        <p className="text-[11px] text-slate-400">{channel.bars} {barLabel}ล่าสุด · เส้นกลาง {channel.changePct > 0 ? "+" : ""}{channel.changePct}% · กว้าง {channel.widthPct}% · {CHANNEL_QUALITY[channel.quality]} (R² {channel.r2})</p>
      </div>
      <span className={`rounded-full px-2 py-1 text-[11px] font-bold ${TONE[channel.direction]}`}>{CHANNEL_NAME[channel.direction]}</span>
    </div>
    <p className="mt-3 text-[11px] text-slate-400">ราคาอยู่ตรงไหนของกรอบ</p>
    <p className={`text-3xl font-bold ${color}`}>{p}%</p>
    <p className="text-[11px] text-slate-500">0% = ขอบล่าง · 100% = ขอบบน</p>
    <div className="relative mt-3 h-2 rounded-full bg-gradient-to-r from-emerald-400/40 via-violet-300/25 to-rose-400/40" aria-hidden>
      <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0b0f16] bg-amber-300" style={{ left: `${p}%` }} />
    </div>
    <div className="mt-3 grid grid-cols-3 gap-2">
      {edges.map((edge) => <div key={edge.label} className="rounded-lg border border-white/8 bg-[#0b0f16]/60 p-2">
        <p className="text-[10px] text-slate-500">{edge.label}</p>
        <p className={`font-mono text-sm font-bold ${edge.tone}`}>{money(edge.price)}</p>
        <p className="text-[10px] text-slate-500">{edge.note}</p>
      </div>)}
    </div>
    <p className="mt-3 text-xs leading-5 text-slate-200"><strong className="text-amber-300">อ่าน:</strong> {headline}</p>
    {notes.map((note) => <p key={note} className="mt-1 text-xs leading-5 text-slate-400">{note}</p>)}
    <p className="mt-2 text-[10px] leading-4 text-slate-500">เส้นกลาง = เส้นตรงที่ลากผ่านราคาปิดได้พอดีที่สุด · ขอบบน/ล่างลากผ่านจุดสูง/ต่ำที่ไกลที่สุดในช่วง · ระบบเลือกช่วงที่ราคาวิ่งตรงที่สุดเอง · ใช้แท่งที่ปิดแล้วเท่านั้น · เป็นเครื่องมือดูภาพ ไม่ใช่สัญญาณซื้อขาย</p>
  </div>;
}
