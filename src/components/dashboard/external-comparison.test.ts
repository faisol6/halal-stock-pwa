import assert from "node:assert/strict";
import test from "node:test";

import { googleFinanceUrl } from "./external-comparison-model.ts";

test("Google Finance comparison URL is HTTPS and encodes a known exchange symbol", () => {
  const url = googleFinanceUrl("BRK.B", "NYSE");
  assert.match(url, /^https:\/\/www\.google\.com\/finance\//);
  assert.match(url, /BRK\.B%3ANYSE/);
  assert.doesNotMatch(url, /price|1777|marketCap/i);
});

test("unknown exchange uses an encoded ticker-only search", () => {
  const url = googleFinanceUrl("A&B");
  assert.match(url, /^https:\/\/www\.google\.com\/finance\/\?q=/);
  assert.match(url, /A%26B/);
});
