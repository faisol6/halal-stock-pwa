import assert from "node:assert/strict";
import test from "node:test";
import { computeAlerts, sortAlerts, type AlertInput } from "./alerts.ts";

const base: AlertInput = { ticker: "SNDK", price: 70, priceTime: null, stop: null, zones: [{ index: 1, low: 66.14, high: 71.2, distancePct: 3.3 }, { index: 2, low: 55.66, high: 57.93, distancePct: 21 }], overall: "STUDY_ONLY" };
const day = "2026-11-27";

test("a price inside a support zone alerts once per day and states the checklist status", () => {
  const alerts = computeAlerts(base, day);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].type, "IN_ZONE");
  assert.equal(alerts[0].id, "2026-11-27:SNDK:IN_ZONE:1");
  assert.match(alerts[0].detail, /ยังไม่ซื้อ/);
});

test("a price just above a zone is 'near', and zones far below the price never alert", () => {
  assert.equal(computeAlerts({ ...base, price: 72.5, zones: [{ ...base.zones[0], distancePct: 1.8 }] }, day)[0].type, "NEAR_ZONE");
  assert.deepEqual(computeAlerts({ ...base, price: 75, zones: [{ ...base.zones[0], distancePct: 5.1 }] }, day), []);
  assert.deepEqual(computeAlerts({ ...base, price: 57, zones: [base.zones[1]] }, day), []);
});

test("holdings alert when the stop is broken or within 2%", () => {
  assert.equal(computeAlerts({ ...base, price: 59, stop: 60, zones: [] }, day)[0].type, "STOP_BROKEN");
  assert.equal(computeAlerts({ ...base, price: 61, stop: 60, zones: [] }, day)[0].type, "NEAR_STOP");
  assert.deepEqual(computeAlerts({ ...base, price: 80, stop: 60, zones: [] }, day), []);
});

test("a passing checklist alerts, missing prices never do, and broken stops sort first", () => {
  const passing = computeAlerts({ ...base, price: 100, zones: [], overall: "PLAN_ELIGIBLE" }, day);
  assert.equal(passing[0].type, "CHECKLIST_PASS");
  assert.deepEqual(computeAlerts({ ...base, price: null }, day), []);
  const sorted = sortAlerts([...passing, ...computeAlerts({ ...base, ticker: "AAPL", price: 59, stop: 60, zones: [] }, day)]);
  assert.equal(sorted[0].type, "STOP_BROKEN");
});
