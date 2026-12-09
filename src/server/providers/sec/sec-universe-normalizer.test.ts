import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { normalizeSecUniverse } from "./sec-universe-normalizer.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/company-tickers-exchange.json", import.meta.url), "utf8"));

test("SEC universe maps supported exchanges, preserves CIK, and deduplicates deterministically", () => {
  const universe = normalizeSecUniverse(fixture);
  assert.deepEqual(universe.map((item) => item.ticker), ["NVDA", "AAPL", "BRK.B", "EXEN", "OTCX", "XETF", "SPAC"]);
  assert.deepEqual(universe.find((item) => item.ticker === "NVDA"), {
    ticker: "NVDA",
    name: "NVIDIA Corporation",
    cik: "0001045810",
    exchange: "NASDAQ",
    securityType: "COMMON_STOCK",
    eligibility: "ELIGIBLE",
    reason: null,
  });
  assert.equal(universe.find((item) => item.ticker === "BRK.B")?.eligibility, "ELIGIBLE");
  assert.equal(universe.find((item) => item.ticker === "EXEN")?.exchange, "NYSEAMERICAN");
});

test("OTC and fund-like rows are excluded while ambiguous company types require review", () => {
  const universe = normalizeSecUniverse(fixture);
  assert.equal(universe.find((item) => item.ticker === "OTCX")?.eligibility, "EXCLUDED");
  assert.equal(universe.find((item) => item.ticker === "XETF")?.securityType, "FUND_OR_ETF");
  assert.equal(universe.find((item) => item.ticker === "XETF")?.eligibility, "EXCLUDED");
  assert.equal(universe.find((item) => item.ticker === "SPAC")?.eligibility, "REVIEW");
});

test("a currently unassigned SEC exchange remains visible but excluded", () => {
  const universe = normalizeSecUniverse({ fields:fixture.fields, data:[[1362988,"Aircastle LTD","AYR",null]] });
  assert.deepEqual(universe[0], {
    ticker:"AYR", name:"Aircastle LTD", cik:"0001362988", exchange:"OTHER",
    securityType:"COMMON_STOCK", eligibility:"EXCLUDED", reason:"Unsupported exchange",
  });
});

test("malformed roots, rows, and unsafe tickers are rejected", () => {
  assert.throws(() => normalizeSecUniverse([]), /root/i);
  assert.throws(() => normalizeSecUniverse({ fields: fixture.fields, data: [[1, "Unsafe", "../BAD", "Nasdaq"]] }), /ticker/i);
  assert.throws(() => normalizeSecUniverse({ fields: fixture.fields, data: [[1, "Missing exchange", "MISS"]] }), /row/i);
});
