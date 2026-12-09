"use client";
import type { ReactNode } from "react";

export function ResearchTools({ expanded, onExpandedChange, summary, children }: {
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  summary: string;
  children: ReactNode;
}) {
  return <section className="min-w-0 rounded-2xl border border-white/10 bg-[#10141d]/80">
    <p className="border-b border-white/7 px-5 py-3 text-xs leading-6 text-amber-200" role="status">{summary}</p>
    <details open={expanded} onToggle={event => onExpandedChange(event.currentTarget.open)}>
      <summary className="cursor-pointer px-5 py-4 text-sm font-semibold text-slate-200 hover:text-sky-200">
        เครื่องมือเพิ่มเติม <span className="ml-2 text-xs font-normal text-slate-400">คะแนนวิเคราะห์ · บันทึกทดลองเทรด</span>
      </summary>
      {expanded ? <div className="space-y-4 px-3 pb-3 sm:px-5 sm:pb-5">{children}</div> : null}
    </details>
  </section>;
}
