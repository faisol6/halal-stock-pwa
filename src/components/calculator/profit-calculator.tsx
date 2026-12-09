"use client";

import { useMemo, useState } from "react";

import {
  calculatePosition,
  type CalculatorFieldErrors,
} from "../../lib/calculator";
import {
  applyDefaultEntryPrice,
  createCalculatorFormState,
  toCalculatorInput,
  updateCalculatorField,
  type CalculatorFormField,
  type CalculatorFormState,
} from "./calculator-form";

interface ProfitCalculatorProps {
  defaultEntryPriceUsd: number;
}

const fields: Array<{
  field: CalculatorFormField;
  label: string;
  prefix: string;
  optional?: boolean;
}> = [
  { field: "capitalThb", label: "เงินทุน / Capital", prefix: "฿" },
  { field: "usdThbRate", label: "USD/THB Rate", prefix: "FX" },
  { field: "entryPriceUsd", label: "ราคาซื้อ / Entry", prefix: "$" },
  {
    field: "exitPriceUsd",
    label: "ราคาขาย / Exit",
    prefix: "$",
    optional: true,
  },
];

const errorMessages: Record<string, string> = {
  required_positive: "กรอกตัวเลขที่มากกว่า 0",
  insufficient_capital: "เงินทุนยังไม่พอซื้อหุ้นเต็ม 1 หุ้น",
};

function formatMoney(value: number, currency: "USD" | "THB") {
  return new Intl.NumberFormat(currency === "THB" ? "th-TH" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(value);
}

export function ProfitCalculator({
  defaultEntryPriceUsd,
}: ProfitCalculatorProps) {
  const [form, setForm] = useState<CalculatorFormState>(() =>
    createCalculatorFormState(defaultEntryPriceUsd),
  );
  const effectiveForm = applyDefaultEntryPrice(form, defaultEntryPriceUsd);
  const result = useMemo(
    () => calculatePosition(toCalculatorInput(effectiveForm)),
    [effectiveForm],
  );
  const errors: CalculatorFieldErrors =
    "errors" in result ? result.errors : {};

  const changeField = (field: CalculatorFormField, value: string) => {
    setForm((current) => updateCalculatorField(current, field, value));
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {fields.map(({ field, label, prefix, optional }) => {
          const error = errors[field];
          const descriptionId = `${field}-description`;
          return (
            <label key={field} className="block">
              <span className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-300">
                {label}
                {optional && (
                  <span className="font-normal text-slate-600">optional</span>
                )}
              </span>
              <span
                className={`flex items-center rounded-lg border bg-[#0a0d13] transition focus-within:ring-2 ${
                  error
                    ? "border-rose-400/50 focus-within:ring-rose-400/20"
                    : "border-white/10 focus-within:border-emerald-400/40 focus-within:ring-emerald-400/10"
                }`}
              >
                <span className="border-r border-white/8 px-3 text-[10px] font-bold text-slate-600">
                  {prefix}
                </span>
                <input
                  className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-slate-100 outline-none"
                  aria-describedby={descriptionId}
                  aria-invalid={Boolean(error)}
                  inputMode="decimal"
                  value={effectiveForm[field]}
                  onChange={(event) => changeField(field, event.target.value)}
                  placeholder={optional ? "ไม่บังคับ" : "0"}
                />
              </span>
              <span
                id={descriptionId}
                className={`mt-1 block min-h-4 text-[10px] ${
                  error ? "text-rose-300" : "text-slate-600"
                }`}
              >
                {error ? errorMessages[error] : " "}
              </span>
            </label>
          );
        })}
      </div>

      {errors.position && (
        <p className="rounded-lg border border-amber-400/20 bg-amber-400/8 px-3 py-2 text-xs text-amber-200">
          {errorMessages[errors.position]}
        </p>
      )}

      {"errors" in result ? (
        <div className="rounded-xl border border-dashed border-white/10 py-9 text-center text-xs text-slate-500">
          กรอกข้อมูลให้ครบเพื่อดูแผนผลตอบแทน / Complete the fields to calculate
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="จำนวนหุ้น / Shares" value={`${result.shares} shares`} />
            <Metric label="เงินลงทุน / Invested" value={formatMoney(result.investedThb, "THB")} detail={formatMoney(result.investedUsd, "USD")} />
            <Metric label="เงินคงเหลือ / Unused" value={formatMoney(result.unusedThb, "THB")} />
            <Metric label="วงเงิน USD / Available" value={formatMoney(result.availableUsd, "USD")} />
          </div>

          <div className="overflow-hidden rounded-xl border border-white/8">
            <div className="grid grid-cols-[1fr_1fr_1fr] bg-white/[0.025] px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              <span>Scenario</span>
              <span className="text-right">Exit price</span>
              <span className="text-right">Profit / Loss</span>
            </div>
            {[...result.scenarios, ...(result.customExit ? [result.customExit] : [])].map(
              (scenario) => (
                <div
                  key={scenario.label}
                  className="grid grid-cols-[1fr_1fr_1fr] items-center border-t border-white/6 px-4 py-3 text-xs"
                >
                  <span className={scenario.changePercent >= 0 ? "text-emerald-300" : "text-rose-300"}>
                    {scenario.label === "Custom" ? "Custom exit" : scenario.label}
                  </span>
                  <span className="text-right tabular-nums text-slate-300">
                    {formatMoney(scenario.exitPriceUsd, "USD")}
                  </span>
                  <span className={`text-right tabular-nums ${scenario.profitThb >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                    {scenario.profitThb >= 0 ? "+" : ""}{formatMoney(scenario.profitThb, "THB")}
                  </span>
                </div>
              ),
            )}
          </div>
        </>
      )}

      <p className="text-[10px] leading-relaxed text-slate-600">
        ประมาณการนี้ยังไม่รวมค่าธรรมเนียม ภาษี และการเปลี่ยนแปลงของอัตราแลกเปลี่ยน / Excludes fees, taxes, and FX movement.
      </p>
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-xl border border-white/7 bg-white/[0.02] p-3">
      <p className="text-[10px] uppercase tracking-wider text-slate-600">{label}</p>
      <p className="mt-1 text-sm font-semibold tabular-nums text-slate-100">{value}</p>
      {detail && <p className="mt-0.5 text-[10px] tabular-nums text-slate-500">{detail}</p>}
    </div>
  );
}
