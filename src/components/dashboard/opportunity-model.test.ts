import assert from "node:assert/strict";
import test from "node:test";

import { MOCK_CATALYSTS } from "../../data/mock-news.ts";
import { MOCK_QUOTES } from "../../data/mock-stocks.ts";
import { composeOpportunitySignals } from "./opportunity-model.ts";

test("opportunity signals combine price, pre-screen, volume, and a catalyst", () => {
  const signals = composeOpportunitySignals(MOCK_QUOTES, MOCK_CATALYSTS);

  assert.equal(signals.length, 3);
  for (const signal of signals) {
    assert.ok(Number.isFinite(signal.price));
    assert.ok(signal.halalLabel.length > 0);
    assert.ok(signal.setupLabel.includes("Vol"));
    assert.ok(signal.catalystHeadline.length > 0);
    assert.equal(signal.disclaimer, "Research signal — not investment advice");
  }
});
