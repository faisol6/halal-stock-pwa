import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { screenHalalStatus } from "../../../lib/halal.ts";
import type { SecCompany } from "./sec-provider.ts";
import { mapSecFactsToHalalInput } from "./sec-halal-mapper.ts";

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));

const company: SecCompany = {
  cik: "0001234567",
  ticker: "EXMP",
  name: "Example Technology Corp",
};

test("SEC facts map to transparent asset-based educational ratios", () => {
  const input = mapSecFactsToHalalInput(
    "EXMP",
    company,
    fixture("submissions.json"),
    fixture("companyfacts.json"),
  );

  assert.match(input.standard, /AAOIFI/);
  assert.equal(input.businessActivity.status, "PASS");
  // Market-value ratios stay empty until prices are applied; the raw SEC amounts are kept.
  assert.equal(input.debt.value, null);
  assert.equal(input.debt.status, "REVIEW_REQUIRED");
  assert.equal(input.debt.threshold, 30);
  assert.ok(input.financials?.debt && input.financials.debt.value > 0);
  assert.equal(input.interestBearingSecurities.threshold, 30);
  assert.equal(input.impermissibleIncome.threshold, 5);
  assert.equal(input.receivablesToAssets.value, 20);
  assert.equal(input.receivablesToAssets.threshold, 49);
  assert.match(input.debt.period, /Q2 2026.*2026-06-30/);
  assert.match(input.debt.source, /SEC EDGAR 10-Q\/A filed 2026-08-10/);
  assert.match(
    input.debt.source,
    /https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/1234567\/000123456726000011/,
  );
});

test("missing SEC numerator remains null and forces review", () => {
  const facts = fixture("companyfacts.json") as {
    facts: { "us-gaap": Record<string, unknown> };
  };
  delete facts.facts["us-gaap"].ShortTermInvestments;
  delete facts.facts["us-gaap"].MarketableSecuritiesCurrent;

  const input = mapSecFactsToHalalInput(
    "EXMP",
    company,
    fixture("submissions.json"),
    facts,
  );

  assert.equal(input.interestBearingSecurities.value, null);
  assert.equal(screenHalalStatus(input).status, "REVIEW_REQUIRED");
});

test("known prohibited and unknown activities are conservative", () => {
  const prohibited = fixture("submissions.json") as Record<string, unknown>;
  prohibited.sicDescription = "Commercial Banks and Interest Lending";
  const unknown = fixture("submissions.json") as Record<string, unknown>;
  unknown.sicDescription = "Diversified Services";

  assert.equal(
    mapSecFactsToHalalInput(
      "EXMP",
      company,
      prohibited,
      fixture("companyfacts.json"),
    ).businessActivity.status,
    "FAIL",
  );
  assert.equal(
    mapSecFactsToHalalInput(
      "EXMP",
      company,
      unknown,
      fixture("companyfacts.json"),
    ).businessActivity.status,
    "REVIEW_REQUIRED",
  );
});

test("known preliminary activity can pass but remains educational", () => {
  const input = mapSecFactsToHalalInput(
    "EXMP",
    company,
    fixture("submissions.json"),
    fixture("companyfacts.json"),
  );
  const assessment = screenHalalStatus(input);

  assert.equal(assessment.criteria[0].status, "PASS");
  // Without market value and interest-income evidence the overall result must not pass.
  assert.equal(assessment.status, "REVIEW_REQUIRED");
  assert.match(assessment.disclaimer, /เบื้องต้น|preliminary/i);
  assert.match(assessment.disclaimer, /ไม่ใช่คำวินิจฉัย/);
  assert.doesNotMatch(assessment.disclaimer, /ข้อมูลจำลอง/);
});
