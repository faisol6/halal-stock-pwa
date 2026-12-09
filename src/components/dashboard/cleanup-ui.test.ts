import test from "node:test";
import assert from "node:assert/strict";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadComponent } from "../../test/render-component.ts";
import type { DataSourceMeta } from "../../types/data-source.ts";
import type { EventCard } from "../../types/event-watch.ts";
import type { Catalyst } from "../../types/news.ts";

const meta: DataSourceMeta = { provider: "Yahoo", sourceLabel: "Public feed", status: "STALE_CACHE", marketTime: "2026-09-29T20:00:00Z", fetchedAt: "2026-09-30T03:00:00Z", cacheAgeMs: 3600000, isDelayed: true, warning: "May be delayed | May be delayed | Preliminary screen", errorReason: "Provider network request failed | Provider network request failed" };

test("source footer deduplicates notices but preserves status, timestamps and failures", () => {
  const { SourceMeta } = loadComponent<{SourceMeta: ComponentType<{meta: DataSourceMeta}>}>(new URL("./source-meta.tsx", import.meta.url));
  const html = renderToStaticMarkup(createElement(SourceMeta, {meta}));
  assert.equal(html.split("May be delayed").length - 1, 1);
  assert.equal(html.split("Provider network request failed").length - 1, 1);
  assert.match(html, /STALE CACHE/);
  assert.match(html, /Preliminary screen/);
  assert.match(html, /<time/);
  assert.doesNotMatch(html, /<details[^>]* open/);
});

test("additional tools remain unmounted when closed, with safety summary always visible", () => {
  const { ResearchTools } = loadComponent<{ResearchTools: ComponentType<{expanded: boolean; onExpandedChange: (value: boolean) => void; summary: string; children: React.ReactNode}>}>(new URL("./research-tools.tsx", import.meta.url));
  let mounts = 0;
  const Child = () => { mounts++; return createElement("p", null, "journal content"); };
  const props = {expanded: false, onExpandedChange: () => {}, summary: "ยังไม่ยืนยัน Halal", children: createElement(Child)};
  const closed = renderToStaticMarkup(createElement(ResearchTools, props));
  assert.match(closed, /ยังไม่ยืนยัน Halal/);
  assert.match(closed, /เครื่องมือเพิ่มเติม/);
  assert.equal(mounts, 0);
  const open = renderToStaticMarkup(createElement(ResearchTools, {...props, expanded: true}));
  assert.match(open, /journal content/);
  assert.equal(mounts, 1);
});

test("unverified historical candidates are not presented as Halal recommendations or empty dollar metrics", () => {
  const { EventWatchCard } = loadComponent<{EventWatchCard: ComponentType<{card: EventCard; onSelect: () => void; onAdd: () => void}>}>(new URL("../discovery/event-watch-card.tsx", import.meta.url));
  const card: EventCard = { ticker: "BE", views: ["REVIEW"], price: null, priceTime: null, events: [], momentum: {eligible: false, relativeVolume: null, return5d: null, ema20: null, averageDollarVolume20: null, closedBarTime: null, reviewReasons: []}, halalStatus: "REVIEW_REQUIRED", reasons: ["ราคาเก่า", "Halal ยังต้องตรวจเพิ่ม"], risks: [], sourceMeta: [meta], radarScore: null, historical: true };
  const html = renderToStaticMarkup(createElement(EventWatchCard, {card, onSelect: () => {}, onAdd: () => {}}));
  assert.match(html, /ตรวจ Halal ด้วยตนเอง/);
  assert.match(html, /ไม่ใช่รายการแนะนำ/);
  assert.match(html, /ไม่มีราคาที่ใช้ได้/);
  assert.doesNotMatch(html, /\$—|EMA20 \$—|Volume เทียบ 20 วัน —/);
  assert.match(html, /ราคาเก่า/);
  const failed = renderToStaticMarkup(createElement(EventWatchCard, {card: {...card, halalStatus: "FAIL"}, onSelect: () => {}, onAdd: () => {}}));
  assert.match(failed, /ตรวจ Halal ด้วยตนเอง/);
  assert.doesNotMatch(failed, /ผ่านเกณฑ์ Halal/);
});

test("news shows Thai impact summary, identifies its limits, and keeps original closed", () => {
  const { CatalystFeed } = loadComponent<{CatalystFeed: ComponentType<{items: Catalyst[]; meta: DataSourceMeta; filter: "all"; onFilterChange: () => void}>}>(new URL("../news/catalyst-feed.tsx", import.meta.url));
  const item: Catalyst = {id: "news", headline: "Issuer announces partnership", summary: "Original English text", thaiSummary: "ข่าวความร่วมมือ อาจมีผลต่อรายได้", thaiSummaryKind: "RULE_BASED_IMPACT", publishedAt: meta.fetchedAt, source: "Public source", sourceUrl: "https://example.org/news", tickers: ["BE"], category: "PARTNERSHIP", sentiment: "POSITIVE", impact: "HIGH", hot: true};
  const html = renderToStaticMarkup(createElement(CatalystFeed, {items: [item], meta, filter: "all", onFilterChange: () => {}}));
  assert.match(html, /ข่าวความร่วมมือ อาจมีผลต่อรายได้/);
  assert.match(html, /ความร่วมมือ/);
  assert.match(html, /สรุปผลกระทบภาษาไทย/);
  assert.match(html, /ไม่ใช่คำแปลเต็มบทความ/);
  assert.match(html, /Original English text/);
  assert.doesNotMatch(html, /<details[^>]* open/);
});

test("country policy notice explains its narrow scope and links to evidence",()=>{
 const {CountryFilterNotice}=loadComponent<{CountryFilterNotice:ComponentType}>(new URL("../discovery/country-filter-notice.tsx",import.meta.url));
 const html=renderToStaticMarkup(createElement(CountryFilterNotice));
 assert.match(html,/อิสราเอล/);assert.match(html,/ไม่เหมารวมจากคู่ค้าหรือข่าว/);
 assert.match(html,/TEVA/);assert.match(html,/https:\/\/www.sec.gov\/Archives/);
 assert.match(html,/ยังไม่ใช่การตรวจครบทุกบริษัท/);
 assert.doesNotMatch(html,/<details[^>]* open/);
});
