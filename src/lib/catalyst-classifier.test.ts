import assert from "node:assert/strict";
import test from "node:test";

import { classifyCatalyst } from "./catalyst-classifier.ts";

test("catalyst classifier maps declared event categories", () => {
  const cases = [
    ["Company reports quarterly earnings beat", "EARNINGS"],
    ["Company raises full-year guidance", "GUIDANCE"],
    ["Company wins multi-year contract", "CONTRACT"],
    ["Company announces strategic partnership", "PARTNERSHIP"],
    ["Company launches new storage product", "PRODUCT"],
    ["FDA approves the company's treatment", "FDA"],
    ["Company files public stock offering", "OFFERING"],
    ["Company prices initial public offering IPO", "IPO"],
  ] as const;

  for (const [headline, category] of cases) {
    assert.equal(classifyCatalyst({ headline }).category, category);
  }
});

test("offering and dilution are high-impact negative risks in Thai", () => {
  const result = classifyCatalyst({
    headline: "Company files common-stock offering",
    summary: "The deal may dilute existing shareholders.",
  });

  assert.equal(result.category, "OFFERING");
  assert.equal(result.sentiment, "NEGATIVE");
  assert.equal(result.impact, "HIGH");
  assert.equal(result.hot, true);
  assert.equal(result.thaiSummaryLabel, "RULE-BASED THAI SUMMARY");
  assert.match(result.thaiSummary, /เพิ่มทุน|Dilution|สัดส่วน/);
});

test("unknown catalyst text stays neutral and low impact", () => {
  const result = classifyCatalyst({ headline: "Company publishes an update" });

  assert.equal(result.category, "PRODUCT");
  assert.equal(result.sentiment, "NEUTRAL");
  assert.equal(result.impact, "LOW");
  assert.equal(result.hot, false);
  assert.match(result.thaiSummary, /ยังไม่พบ|ไม่ชัดเจน/);
});
