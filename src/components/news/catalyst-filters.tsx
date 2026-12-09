import {
  CATALYST_SHORTCUTS,
  type CatalystShortcut,
} from "./catalyst-model";

interface CatalystFiltersProps {
  value: CatalystShortcut;
  onChange: (value: CatalystShortcut) => void;
}

export function CatalystFilters({ value, onChange }: CatalystFiltersProps) {
  return (
    <div
      className="flex gap-2 overflow-x-auto pb-2 [scrollbar-width:thin]"
      role="toolbar"
      aria-label="Catalyst filters"
    >
      {CATALYST_SHORTCUTS.map((shortcut) => (
        <button
          key={shortcut.value}
          type="button"
          aria-pressed={value === shortcut.value}
          onClick={() => onChange(shortcut.value)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
            value === shortcut.value
              ? "border-sky-400/35 bg-sky-400/12 text-sky-200"
              : "border-white/8 bg-white/[0.02] text-slate-500 hover:border-white/15 hover:text-slate-300"
          }`}
        >
          {shortcut.label}
        </button>
      ))}
    </div>
  );
}
