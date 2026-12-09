import type {DiscoveryCandidateResult} from "../../types/discovery";
export function CandidateCard({candidate,onOpen}:{candidate:DiscoveryCandidateResult;onOpen:(ticker:string)=>void}){
  const sources=[...new Set(candidate.sourceMeta.map((meta)=>`${meta.provider} · ${meta.status}`))];
  return <article className="rounded-xl border border-white/10 bg-black/15 p-4">
    <div className="flex items-start justify-between gap-3"><div><strong className="text-lg text-white">{candidate.ticker}</strong><p className="mt-1 text-xs text-sky-300">{candidate.discoveredBy==="NEWS"?"พบข่าวเหตุการณ์ที่เกี่ยวข้อง":"พบจากโครงสร้างราคา"}</p></div><div className="text-right"><span className="block text-xl font-black text-emerald-300">{candidate.score}/100</span><span className="text-[10px] text-slate-400">คะแนนวิจัย</span></div></div>
    <p className="mt-2 text-xs text-amber-200">Halal: {candidate.halalStatus} · {candidate.extremeRisk?"ผันผวนสูง":candidate.actionability==="ACTIONABLE"?"เปิด Analysis เพื่อตรวจจุดเข้า":"เฝ้าดู / ยังไม่ใช่จุดซื้อ"}</p>
    <div className="mt-2 flex flex-wrap gap-1">{sources.map((source)=><span key={source} className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">{source}</span>)}</div>
    <p className="mt-2 text-[10px] text-slate-400">ประเมิน {new Date(candidate.evaluatedAt).toLocaleString("th-TH")}</p>
    <ul className="mt-3 space-y-1 text-xs text-slate-300">{candidate.reasons.map((reason)=><li key={reason}>• {reason}</li>)}</ul>
    {candidate.catalystEvidence?.length?<div className="mt-3 space-y-3">{candidate.catalystEvidence.slice(0,2).map((event)=><div key={event.sourceUrl+event.headline} className="border-t border-white/10 pt-3"><a href={event.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-sky-200 hover:underline">{event.headline} ↗</a><p className="mt-1 text-[10px] text-slate-400">{event.source} · {new Date(event.publishedAt).toLocaleString("th-TH")} · {event.confidence==="OFFICIAL"?"ประกาศหน่วยงาน":event.confidence==="UNCONFIRMED"?"คาดการณ์ / ยังไม่ยืนยัน":"รายงานจากสื่อ — ตรวจต้นฉบับ"}</p><p className="mt-1 text-xs text-slate-300">{event.relevance}</p></div>)}</div>:null}
    {candidate.waitFor?<p className="mt-3 rounded-lg bg-sky-300/5 p-3 text-xs leading-5 text-sky-100">{candidate.waitFor}</p>:null}
    <details className="mt-3 text-xs text-slate-400"><summary>สูตรและข้อจำกัดของคะแนน</summary><div className="mt-2 space-y-1">{candidate.components.map((item)=><p key={item.name}>{item.name}: {item.score}/{item.weight}</p>)}</div><p className="mt-2">{candidate.invalidationConditions.join(" · ")}</p><p className="mt-2">คะแนนไม่ใช่เปอร์เซ็นต์กำไรหรือโอกาสชนะ</p></details>
    <button type="button" onClick={()=>onOpen(candidate.ticker)} className="mt-3 rounded-lg border border-sky-300/25 px-3 py-2 text-xs font-bold text-sky-300">ดูแนวรับ–แนวต้านและวิเคราะห์ →</button>
  </article>;
}
