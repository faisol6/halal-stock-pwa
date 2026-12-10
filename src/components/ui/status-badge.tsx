import type { ReactNode } from "react";

type Tone = "positive" | "negative" | "warning" | "neutral" | "info";

const tones: Record<Tone, string> = {
  positive: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
  negative: "border-rose-400/25 bg-rose-400/10 text-rose-300",
  warning: "border-amber-400/25 bg-amber-400/10 text-amber-300",
  neutral: "border-slate-400/20 bg-slate-400/10 text-slate-300",
  info: "border-sky-400/25 bg-sky-400/10 text-sky-300",
};

export function StatusBadge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
