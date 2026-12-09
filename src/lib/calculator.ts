export interface CalculatorInput {
  capitalThb: number;
  usdThbRate: number;
  entryPriceUsd: number;
  exitPriceUsd?: number;
}

export type CalculatorField = keyof CalculatorInput | "position";
export type CalculatorFieldErrors = Partial<Record<CalculatorField, string>>;

export interface ProfitScenario {
  label: string;
  changePercent: number;
  exitPriceUsd: number;
  proceedsUsd: number;
  profitUsd: number;
  profitThb: number;
}

export interface CalculatorResult {
  shares: number;
  availableUsd: number;
  investedUsd: number;
  investedThb: number;
  unusedThb: number;
  scenarios: ProfitScenario[];
  customExit?: ProfitScenario;
}

export function validateCalculatorInput(
  input: CalculatorInput,
): CalculatorFieldErrors {
  const errors: CalculatorFieldErrors = {};
  const requiredFields = [
    "capitalThb",
    "usdThbRate",
    "entryPriceUsd",
  ] as const;

  for (const field of requiredFields) {
    if (!Number.isFinite(input[field]) || input[field] <= 0) {
      errors[field] = "required_positive";
    }
  }

  if (
    input.exitPriceUsd !== undefined &&
    (!Number.isFinite(input.exitPriceUsd) || input.exitPriceUsd <= 0)
  ) {
    errors.exitPriceUsd = "required_positive";
  }

  if (
    Object.keys(errors).length === 0 &&
    Math.floor(input.capitalThb / input.usdThbRate / input.entryPriceUsd) < 1
  ) {
    errors.position = "insufficient_capital";
  }

  return errors;
}

export function calculatePosition(
  input: CalculatorInput,
): CalculatorResult | { errors: CalculatorFieldErrors } {
  const errors = validateCalculatorInput(input);
  if (Object.keys(errors).length > 0) {
    return { errors };
  }

  const availableUsd = input.capitalThb / input.usdThbRate;
  const shares = Math.floor(availableUsd / input.entryPriceUsd);
  const investedUsd = shares * input.entryPriceUsd;
  const investedThb = investedUsd * input.usdThbRate;
  const unusedThb = input.capitalThb - investedThb;

  const scenarioFromExit = (
    exitPriceUsd: number,
    changePercent: number,
    label: string,
  ) => {
    const proceedsUsd = shares * exitPriceUsd;
    const profitUsd = proceedsUsd - investedUsd;

    return {
      label,
      changePercent,
      exitPriceUsd: Number(exitPriceUsd.toFixed(2)),
      proceedsUsd: Number(proceedsUsd.toFixed(2)),
      profitUsd: Number(profitUsd.toFixed(2)),
      profitThb: Number((profitUsd * input.usdThbRate).toFixed(2)),
    } satisfies ProfitScenario;
  };

  const result: CalculatorResult = {
    shares,
    availableUsd,
    investedUsd: Number(investedUsd.toFixed(2)),
    investedThb: Number(investedThb.toFixed(2)),
    unusedThb: Number(unusedThb.toFixed(2)),
    scenarios: [-5, 5, 10, 20].map((percent) =>
      scenarioFromExit(
        input.entryPriceUsd * (1 + percent / 100),
        percent,
        `${percent}%`,
      ),
    ),
  };

  if (input.exitPriceUsd !== undefined) {
    const customPercent =
      ((input.exitPriceUsd - input.entryPriceUsd) / input.entryPriceUsd) * 100;
    result.customExit = scenarioFromExit(
      input.exitPriceUsd,
      Number(customPercent.toFixed(2)),
      "Custom",
    );
  }

  return result;
}
