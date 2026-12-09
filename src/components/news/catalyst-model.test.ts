import assert from "node:assert/strict";
import test from "node:test";

import { MOCK_CATALYSTS } from "../../data/mock-news.ts";
import {
  CATALYST_SHORTCUTS,
  filterCatalysts,
  formatRelativeAge,
  getCatalystCopy,
  newsTrustLabel,
  prioritizeTicker,
} from "./catalyst-model.ts";
import type { DataSourceMeta } from "../../types/data-source.ts";

const sourceMeta = (status: DataSourceMeta["status"]): DataSourceMeta => ({
  provider: "yahoo",
  sourceLabel: "Yahoo public feed",
  marketTime: "2026-09-27T10:00:00.000Z",
  fetchedAt: "2026-09-27T10:01:00.000Z",
  cacheAgeMs: 60_000,
  isDelayed: status === "DELAYED",
  status,
  warning: null,
  errorReason: null,
});

test("exposes every approved news shortcut", () => {
  assert.deepEqual(
    CATALYST_SHORTCUTS.map((item) => item.label),
    [
      "ทั้งหมด",
      "ประเด็นเด่น",
      "เชิงบวก",
      "เชิงลบ",
      "AI",
      "ความร่วมมือ",
      "ผลประกอบการ",
      "สัญญา",
      "ผลิตภัณฑ์",
      "FDA",
      "เพิ่มทุน",
      "แนวโน้มธุรกิจ",
      "IPO",
    ],
  );
});

test("maps one active shortcut to deterministic catalyst results", () => {
  assert.equal(filterCatalysts(MOCK_CATALYSTS, "all").length, 9);
  assert.ok(filterCatalysts(MOCK_CATALYSTS, "hot").every((item) => item.hot));
  assert.ok(
    filterCatalysts(MOCK_CATALYSTS, "good").every(
      (item) => item.sentiment === "POSITIVE",
    ),
  );
  assert.deepEqual(
    filterCatalysts(MOCK_CATALYSTS, "offering").map((item) => item.id),
    ["eose-offering"],
  );
});

test("returns an explicit empty result for a filter without matching data", () => {
  const withoutAi = MOCK_CATALYSTS.filter((item) => item.category !== "AI");
  assert.deepEqual(filterCatalysts(withoutAi, "ai"), []);
});

test("prioritizes the selected ticker without hiding the all feed", () => {
  const prioritized = prioritizeTicker(MOCK_CATALYSTS, "EOSE");
  assert.equal(prioritized.length, MOCK_CATALYSTS.length);
  assert.equal(prioritized[0].tickers[0], "EOSE");
  assert.equal(prioritized[1].tickers[0], "EOSE");
});

test("formats a stable compact relative age", () => {
  const now = new Date("2026-09-27T10:40:00.000Z");
  assert.equal(formatRelativeAge("2026-09-27T08:40:00.000Z", now), "2h ago");
  assert.equal(formatRelativeAge("2026-09-25T08:40:00.000Z", now), "2d ago");
});

test("uses Thai catalyst copy when it is available and preserves English as reference", () => {
  const copy = getCatalystCopy(MOCK_CATALYSTS[0]);

  assert.equal(copy.headline, "Nebius ประกาศความร่วมมือเชิงกลยุทธ์ด้านโครงสร้างพื้นฐาน AI");
  assert.equal(copy.summary, "ความร่วมมือจำลองนี้ช่วยขยายการเข้าถึงทรัพยากรประมวลผลแบบเร่งความเร็ว");
  assert.equal(copy.englishHeadline, MOCK_CATALYSTS[0].headline);
});

test("news trust labels are determined by envelope metadata", () => {
  assert.equal(newsTrustLabel(sourceMeta("LIVE")), "PUBLIC FEED");
  assert.equal(newsTrustLabel(sourceMeta("DELAYED")), "PUBLIC FEED");
  assert.equal(newsTrustLabel(sourceMeta("FRESH_CACHE")), "FRESH CACHE");
  assert.equal(newsTrustLabel(sourceMeta("STALE_CACHE")), "STALE CACHE");
  assert.equal(newsTrustLabel(sourceMeta("MOCK_FALLBACK")), "MOCK FALLBACK");
  assert.equal(newsTrustLabel(sourceMeta("UNAVAILABLE")), "UNAVAILABLE");
});
