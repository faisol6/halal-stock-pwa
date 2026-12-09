import assert from "node:assert/strict";
import test from "node:test";
import { screenBusiness } from "./halal-business.ts";

test("banks, alcohol and tobacco fail by industry code even with a neutral description", () => {
  assert.equal(screenBusiness("6022", "State Commercial Banks").status, "FAIL");
  assert.equal(screenBusiness("2082", "Malt Beverages").status, "FAIL");
  assert.equal(screenBusiness("2111", "Cigarettes").status, "FAIL");
  // Soft drinks share the word "beverages" but are not prohibited: they need a manual look.
  assert.equal(screenBusiness("2086", "Bottled & Canned Soft Drinks & Carbonated Waters").status, "REVIEW_REQUIRED");
});

test("mixed industries need a manual look; clear technology passes only the core-business test", () => {
  assert.equal(screenBusiness("7011", "Hotels & Motels").status, "REVIEW_REQUIRED");
  assert.equal(screenBusiness("6770", "Blank Checks").status, "REVIEW_REQUIRED");
  const tech = screenBusiness("3674", "Semiconductors & Related Devices");
  assert.equal(tech.status, "PASS");
  assert.match(tech.reason, /ยังไม่ได้ตรวจสัดส่วนรายได้/);
  assert.equal(screenBusiness("8000", "Services-Health Services").status, "REVIEW_REQUIRED");
});
