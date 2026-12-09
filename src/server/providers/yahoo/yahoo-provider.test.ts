import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { YahooProvider } from "./yahoo-provider.ts";

const searchFixture: unknown = JSON.parse(
  readFileSync(new URL("./fixtures/search.json", import.meta.url), "utf8"),
);
const chartFixture: unknown = JSON.parse(
  readFileSync(new URL("./fixtures/chart.json", import.meta.url), "utf8"),
);

test("Yahoo provider emits normalized payloads and whitelisted query URLs", async () => {
  const urls: string[] = [];
  const http = {
    async getJson<T>(url: URL): Promise<T> {
      urls.push(url.toString());
      return (url.pathname.includes("/chart/")
        ? chartFixture
        : searchFixture) as T;
    },
  };
  const provider = new YahooProvider(http, () => new Date("2026-09-27T03:00:00.000Z"));

  const search = await provider.searchStocks("sandisk");
  const quote = await provider.getQuote("SNDK");
  const history = await provider.getHistory("SNDK", "5m", "5d");
  const news = await provider.listCatalysts("SNDK");

  assert.equal(search.data[0]?.ticker, "SNDK");
  assert.equal(quote.data.price, 82.4);
  assert.equal(history.data.length, 3);
  assert.equal(news.data[0]?.category, "GUIDANCE");
  assert.equal(news.data[0]?.headline, "Sandisk raises quarterly revenue guidance");
  assert.equal(news.data[0]?.thaiSummaryKind, "RULE_BASED_IMPACT");
  assert.ok(urls[0]?.includes("q=sandisk"));
  assert.ok(urls[1]?.includes("interval=1m"));
  assert.ok(urls[1]?.includes("range=1d"));
  assert.ok(urls[2]?.includes("interval=5m"));
  assert.ok(urls[2]?.includes("range=5d"));
  assert.ok(urls[3]?.includes("newsCount=20"));
  assert.equal(quote.sourceLabel, "Yahoo Finance public endpoint (unofficial)");
  assert.equal(quote.isDelayed, true);
});
