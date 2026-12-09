import type { CalculatorInput } from "../../lib/calculator.ts";

export type CalculatorFormField =
  | "capitalThb"
  | "usdThbRate"
  | "entryPriceUsd"
  | "exitPriceUsd";

export interface CalculatorFormState {
  capitalThb: string;
  usdThbRate: string;
  entryPriceUsd: string;
  exitPriceUsd: string;
  entryOverridden: boolean;
}

export function createCalculatorFormState(
  defaultEntryPriceUsd: number,
): CalculatorFormState {
  return {
    capitalThb: "30000",
    usdThbRate: "31.5",
    entryPriceUsd: String(defaultEntryPriceUsd),
    exitPriceUsd: "",
    entryOverridden: false,
  };
}

export function updateCalculatorField(
  state: CalculatorFormState,
  field: CalculatorFormField,
  value: string,
): CalculatorFormState {
  return {
    ...state,
    [field]: value,
    entryOverridden:
      field === "entryPriceUsd" ? true : state.entryOverridden,
  };
}

export function applyDefaultEntryPrice(
  state: CalculatorFormState,
  defaultEntryPriceUsd: number,
): CalculatorFormState {
  if (state.entryOverridden) return state;

  return {
    ...state,
    entryPriceUsd: String(defaultEntryPriceUsd),
  };
}

export function toCalculatorInput(
  state: CalculatorFormState,
): CalculatorInput {
  const requiredNumber = (value: string) =>
    value.trim() === "" ? Number.NaN : Number(value);

  return {
    capitalThb: requiredNumber(state.capitalThb),
    usdThbRate: requiredNumber(state.usdThbRate),
    entryPriceUsd: requiredNumber(state.entryPriceUsd),
    exitPriceUsd:
      state.exitPriceUsd.trim() === ""
        ? undefined
        : Number(state.exitPriceUsd),
  };
}
