import assert from "node:assert/strict";
import test from "node:test";
import {
  distanceToTargetPct,
  evaluateTargetPriceAlert,
  normalizeAlertInput,
  type TargetPriceAlert,
} from "./price-alerts.ts";

function makeAlert(overrides: Partial<TargetPriceAlert> = {}): TargetPriceAlert {
  return {
    id: "alert-1",
    ticker: "NVDA",
    targetPrice: 125,
    direction: "BELOW",
    nearPercent: 2,
    includeExtendedHours: true,
    note: "ไม้แรก",
    enabled: true,
    nearNotifiedAt: null,
    hitNotifiedAt: null,
    createdAt: "2026-12-11T10:00:00.000Z",
    ...overrides,
  };
}

test("normalizeAlertInput validates ticker, target price, and clamps nearPercent", () => {
  const clean = normalizeAlertInput({ ticker: " nvda ", targetPrice: 125.126, direction: "BELOW", nearPercent: 15, note: " test " });
  assert.equal(clean.ticker, "NVDA");
  assert.equal(clean.targetPrice, 125.13);
  assert.equal(clean.nearPercent, 10);
  assert.equal(clean.note, "test");
  assert.throws(() => normalizeAlertInput({ ticker: "bad ticker!", targetPrice: 100, direction: "BELOW" }));
  assert.throws(() => normalizeAlertInput({ ticker: "NVDA", targetPrice: -5, direction: "BELOW" }));
});

test("evaluateTargetPriceAlert fires NEAR then HIT once each and respects extended-hours AH/PM prices", () => {
  const alert = makeAlert();

  // Too far above $125 (125 * 1.02 = 127.50) -> no alert
  assert.equal(evaluateTargetPriceAlert(alert, { price: 130 }), null);

  // Within 2% above $125 -> fires NEAR
  const near = evaluateTargetPriceAlert(alert, { price: 126.5 });
  assert.equal(near?.kind, "NEAR");
  assert.ok(near?.title.includes("NVDA"));
  assert.ok(near?.body.includes("$126.50"));

  // Once nearNotifiedAt is set, does not spam NEAR again
  const afterNear = makeAlert({ nearNotifiedAt: "2026-12-11T11:00:00.000Z" });
  assert.equal(evaluateTargetPriceAlert(afterNear, { price: 126.2 }), null);

  // After-Hours price drops to $124.80 -> fires HIT with AH label
  const hitAh = evaluateTargetPriceAlert(afterNear, {
    price: 127.25,
    extendedHours: { session: "POST", price: 124.8, change: -2.45, changePercent: -1.93, asOf: "2026-12-11T21:15:00Z" },
  });
  assert.equal(hitAh?.kind, "HIT");
  assert.ok(hitAh?.body.includes("หลังตลาดปิด (AH)"));
  assert.ok(hitAh?.body.includes("$124.80"));

  // Once hitNotifiedAt is set, does not fire again until reset
  const afterHit = makeAlert({ hitNotifiedAt: "2026-12-11T21:15:00Z" });
  assert.equal(evaluateTargetPriceAlert(afterHit, { price: 124 }), null);
});

test("evaluateTargetPriceAlert supports ABOVE (take-profit) alerts and distanceToTargetPct", () => {
  const tp = makeAlert({ direction: "ABOVE", targetPrice: 140, nearPercent: 1.5 });
  assert.equal(evaluateTargetPriceAlert(tp, { price: 135 }), null);
  assert.equal(evaluateTargetPriceAlert(tp, { price: 138.5 })?.kind, "NEAR");
  assert.equal(evaluateTargetPriceAlert(tp, { price: 140.2 })?.kind, "HIT");
  assert.equal(distanceToTargetPct(127.25, 125), -1.77);
});
