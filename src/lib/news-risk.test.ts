import assert from "node:assert/strict";
import test from "node:test";
import { assessNewsRisk, classifyHeadline } from "./news-risk.ts";
import { classifyCatalyst } from "./catalyst-classifier.ts";
import type { Catalyst } from "../types/news.ts";

const now = new Date("2026-11-27T00:00:00Z");
function item(headline: string, tickers: string[], hoursAgo = 6): Catalyst {
  return { id: headline, headline, summary: "", publishedAt: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(), source: "Test wire", sourceUrl: "https://example.com/a", tickers, category: "PRODUCT", sentiment: "NEUTRAL", impact: "LOW", hot: false };
}

// Real Yahoo headlines for SNDK on 2026-11-25/26 that the old rules all left as NEUTRAL.
const sndkFeed = [
  item("Sandisk Stock Plunges 12% as AI Memory Fears Deepen", ["SNDK"]),
  item("SK hynix Falls 5%, Sandisk Down 10% as Asian Chip Stocks Give Back the Huang Rally", ["SNDK", "SKHY", "WDC"]),
  item("Sandisk Trades at Under 3x Earnings After an 8-for-1 Split and a 70% Crash. Why SNDK Stock Isn’t Doomed Despite NAND Price Warnings.", ["SNDK", "MU"]),
  item("Sandisk’s 8-for-1 Split Is Done. Here’s What Investors Should Do Next.", ["SNDK", "NVDA"]),
  item("Micron and Sandisk Are Two of the Cheapest AI Chip Stocks to Own", ["MU", "SNDK"]),
  item("Seagate Shares Tumble 46% in 6 months: Buy, Sell or Hold STX Now?", ["STX", "WDC", "SNDK"]),
];

test("price-crash and fear headlines are negative, not neutral", () => {
  assert.equal(classifyHeadline(sndkFeed[0].headline, "SNDK", "Sandisk Corporation").signal, "NEGATIVE_PRICE_ACTION");
  assert.equal(classifyCatalyst({ headline: sndkFeed[0].headline }).sentiment, "NEGATIVE");
});

test("a headline about another company is a mention, not direct evidence", () => {
  const seagate = classifyHeadline(sndkFeed[5].headline, "SNDK", "Sandisk Corporation");
  assert.equal(seagate.direct, false);
  assert.equal(classifyHeadline(sndkFeed[0].headline, "SNDK", "Sandisk Corporation").direct, true);
});

test("the SNDK feed is negative pressure and flags the stock split", () => {
  const result = assessNewsRisk({ items: sndkFeed, usable: true, ticker: "SNDK", companyName: "Sandisk Corporation", now });
  assert.equal(result.status, "NEGATIVE_PRESSURE");
  assert.equal(result.splitMentioned, true);
  assert.equal(result.mentionCount, 1);
  assert.equal(result.items[0].direct, true);
});

test("promotional 'buy now' pieces cannot outweigh a real price crash", () => {
  // The SNDK feed on 2026-11-27 had one crash report next to several "cheapest / better buy" articles.
  const feed = [
    item("Sandisk Stock Plunges 12% as AI Memory Fears Deepen", ["SNDK"]),
    item("Micron and Sandisk Are Two of the Cheapest AI Chip Stocks to Own", ["SNDK"]),
    item("Qualcomm vs. Sandisk: Which Technology Stock Is a Better Buy for 2027?", ["SNDK"]),
    item("Sandisk Is the Cheapest Memory Stock I'd Buy Now", ["SNDK"]),
  ];
  const result = assessNewsRisk({ items: feed, usable: true, ticker: "SNDK", companyName: "Sandisk Corporation", now });
  assert.equal(result.status, "NEGATIVE_PRESSURE");
  assert.match(result.summary, /น้ำหนักลบ 2 ต่อบวก 1\.5/);
});

test("material events block even when price commentary is positive", () => {
  const result = assessNewsRisk({ items: [item("Acme announces $200 million public offering", ["ACME"]), item("Acme shares jump 8%", ["ACME"])], usable: true, ticker: "ACME", companyName: "Acme Inc", now });
  assert.equal(result.status, "NEGATIVE_EVENT");
});

test("speculative wording never becomes a confirmed event", () => {
  assert.notEqual(classifyHeadline("Acme could announce a stock offering", "ACME", "Acme Inc").signal, "NEGATIVE_EVENT");
  assert.notEqual(classifyHeadline("Acme may raise guidance?", "ACME", "Acme Inc").signal, "POSITIVE_EVENT");
});

test("unknown wording is unassessed, and unusable feeds are unavailable rather than safe", () => {
  assert.equal(assessNewsRisk({ items: [item("Acme publishes an update", ["ACME"])], usable: true, ticker: "ACME", companyName: "Acme Inc", now }).status, "NO_CLEAR_SIGNAL");
  assert.equal(assessNewsRisk({ items: sndkFeed, usable: false, ticker: "SNDK", companyName: null, now }).status, "UNAVAILABLE");
  assert.equal(assessNewsRisk({ items: [item("Sandisk Stock Plunges 12%", ["SNDK"], 24 * 10)], usable: true, ticker: "SNDK", companyName: null, now }).status, "NO_RECENT_NEWS");
});
