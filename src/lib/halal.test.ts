import assert from "node:assert/strict";
import test from "node:test";

import type { HalalScreenInput } from "../types/halal.ts";
import { screenHalalStatus } from "./halal.ts";

function input(
  overrides: Partial<{
    businessStatus: "PASS" | "FAIL" | "REVIEW_REQUIRED";
    debt: number | null;
    securities: number | null;
    receivables: number | null;
  }> = {},
): HalalScreenInput {
  const valueOrDefault = (
    key: "debt" | "securities" | "receivables",
    fallback: number,
  ) => (Object.hasOwn(overrides, key) ? overrides[key]! : fallback);
  const metric = (value: number | null, threshold: number) => ({
    value,
    threshold,
    unit: "PERCENT" as const,
    period: "Q2 2026",
    source: "Mock SEC 10-Q facts",
  });

  return {
    ticker: "TEST",
    standard: "AAOIFI educational mock",
    businessActivity: {
      status: overrides.businessStatus ?? "PASS",
      summary: "Mock business activity",
      period: "Q2 2026",
      source: "Mock company profile",
    },
    debt: metric(valueOrDefault("debt", 18), 30),
    interestBearingSecurities: metric(valueOrDefault("securities", 12), 30),
    impermissibleIncome: metric(1, 5),
    receivablesToAssets: metric(valueOrDefault("receivables", 22), 49),
  };
}

test("complete inputs at or below inclusive thresholds pass", () => {
  const assessment = screenHalalStatus(
    input({ debt: 30, securities: 30, receivables: 49 }),
  );

  assert.equal(assessment.status, "PASS");
  assert.equal(assessment.criteria.length, 5);
  assert.ok(assessment.criteria.every((criterion) => criterion.status === "PASS"));
  assert.equal(assessment.criteria[1].period, "Q2 2026");
  assert.equal(assessment.criteria[1].source, "Mock SEC 10-Q facts");
  assert.match(assessment.disclaimer, /ไม่ใช่คำวินิจฉัย/);
});

test("a failed business activity produces an overall failure", () => {
  const assessment = screenHalalStatus(input({ businessStatus: "FAIL" }));

  assert.equal(assessment.status, "FAIL");
});

test("a financial ratio above its threshold produces an overall failure", () => {
  const assessment = screenHalalStatus(input({ debt: 30.01 }));

  assert.equal(assessment.status, "FAIL");
  assert.equal(
    assessment.criteria.find((criterion) => criterion.key === "debt")?.status,
    "FAIL",
  );
});

test("missing required facts produce review required", () => {
  const assessment = screenHalalStatus(input({ securities: null }));

  assert.equal(assessment.status, "REVIEW_REQUIRED");
});

test("a known failure takes precedence over missing data", () => {
  const assessment = screenHalalStatus(input({ debt: 45, securities: null }));

  assert.equal(assessment.status, "FAIL");
});

test("the screening disclaimer applies to supplied real or mock evidence", () => {
  const assessment = screenHalalStatus(input());

  assert.match(assessment.disclaimer, /เบื้องต้น|preliminary/i);
  assert.doesNotMatch(assessment.disclaimer, /ข้อมูลจำลอง/);
});
