import assert from "node:assert/strict";
import test from "node:test";

import {
  applyDefaultEntryPrice,
  createCalculatorFormState,
  toCalculatorInput,
  updateCalculatorField,
} from "./calculator-form.ts";

test("creates a usable calculator form from the selected stock price", () => {
  assert.deepEqual(createCalculatorFormState(150), {
    capitalThb: "30000",
    usdThbRate: "31.5",
    entryPriceUsd: "150",
    exitPriceUsd: "",
    entryOverridden: false,
  });
});

test("updates a default entry until the user overrides the field", () => {
  const initial = createCalculatorFormState(150);
  const updatedDefault = applyDefaultEntryPrice(initial, 180);
  const overridden = updateCalculatorField(updatedDefault, "entryPriceUsd", "175");

  assert.equal(updatedDefault.entryPriceUsd, "180");
  assert.equal(applyDefaultEntryPrice(overridden, 220).entryPriceUsd, "175");
});

test("converts numeric text and preserves blank values as invalid input", () => {
  const valid = createCalculatorFormState(150);
  assert.deepEqual(toCalculatorInput(valid), {
    capitalThb: 30_000,
    usdThbRate: 31.5,
    entryPriceUsd: 150,
    exitPriceUsd: undefined,
  });

  const invalid = updateCalculatorField(valid, "capitalThb", "");
  assert.ok(Number.isNaN(toCalculatorInput(invalid).capitalThb));
});
