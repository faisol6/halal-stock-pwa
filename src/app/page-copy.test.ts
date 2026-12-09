import assert from "node:assert/strict";
import test from "node:test";

import { getPageCopy } from "./page-copy.ts";

test("exposes the bilingual terminal identity", () => {
  const copy = getPageCopy();

  assert.equal(copy.title, "HALAL STOCK TERMINAL");
  assert.equal(copy.badge, "HYBRID LIVE DATA");
  assert.equal(copy.description, "ระบบวิเคราะห์หุ้นส่วนตัว");
  assert.match(copy.strategyStatus, /UNVALIDATED/);
  assert.match(copy.noGuarantee, /ไม่รับประกันกำไร/);
  assert.match(copy.halalBlocker, /Halal.*บล็อก/i);
  assert.match(copy.maximumRisk, /สูงสุด.*2%/);
  assert.match(copy.noLiveSetup, /ไม่ใช่สัญญาณเข้าเทรด/);
});
