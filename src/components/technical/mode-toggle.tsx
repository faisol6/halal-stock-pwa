import type { AnalysisMode } from "../../types/analysis";

export function ModeToggle({ value, onChange }: { value:AnalysisMode; onChange:(mode:AnalysisMode)=>void }) {
  return <div className="inline-flex rounded-xl border border-white/10 bg-black/20 p-1" aria-label="Analysis mode">
    {(["day","swing"] as const).map((mode)=><button key={mode} type="button" onClick={()=>onChange(mode)} className={`rounded-lg px-4 py-2 text-xs font-black ${value===mode?"bg-emerald-400 text-slate-950":"text-slate-500 hover:text-white"}`}>{mode==="day"?"DAY TRADE":"SWING"}</button>)}
  </div>;
}
