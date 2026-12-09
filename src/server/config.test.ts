import assert from "node:assert/strict";
import test from "node:test";

import { loadServerConfig, redactSecrets, validateTicker } from "./config.ts";

test("ticker validation normalizes supported US symbols", () => {
  assert.equal(validateTicker(" sndk "), "SNDK");
  assert.equal(validateTicker("A"), "A");
  assert.equal(validateTicker("BRK.B"), "BRK.B");
  assert.equal(validateTicker("ABC-1"), "ABC-1");
});

test("ticker validation rejects unsafe or unsupported symbols", () => {
  for (const value of ["", "../SNDK", "BRK B", "หุ้น", "ABCDEFGHIJK"]) {
    assert.throws(() => validateTicker(value), /invalid ticker/i);
  }
});

test("server config exposes approved cache and provider defaults", () => {
  const config = loadServerConfig({});

  assert.deepEqual(config.ttlMs, {
    quote: 12_000,
    intradayHistory: 120_000,
    dailyHistory: 900_000,
    news: 600_000,
    sec: 86_400_000,
    translation: 2_592_000_000,
  });
  assert.equal(config.cacheDirectory, ".data/cache");
  assert.equal(config.journalDirectory, ".data/journal");
  assert.equal(config.watchlistPath, ".data/watchlist.json");
  assert.equal(config.discoveryDirectory, ".data/discovery");
  assert.deepEqual(config.discoveryPriorityTickers.slice(0, 2), ["VICR", "AXTI"]);
  assert.equal(config.secUserAgent, null);
  assert.equal(config.upstreamTimeoutMs, 8_000);
  assert.equal(config.retryCount, 2);
  assert.equal(config.runLiveSmoke, false);
  assert.equal(config.alpacaConfigured, false);
  assert.equal(config.alpacaKeyId, null);
  assert.equal(config.alpacaSecretKey, null);
});

test("server config reads optional local environment values", () => {
  const config = loadServerConfig({
    SEC_USER_AGENT: "HalalStockTerminal/0.1 contact@example.com",
    RUN_LIVE_SMOKE: "1",
    DISCOVERY_PRIORITY_TICKERS: "vicr, axti, VICR",
  });

  assert.equal(config.secUserAgent, "HalalStockTerminal/0.1 contact@example.com");
  assert.equal(config.runLiveSmoke, true);
  assert.deepEqual(config.discoveryPriorityTickers, ["VICR", "AXTI"]);
});

test("Alpaca requires a complete private pair and secrets are redacted", () => {
  const partial = loadServerConfig({ ALPACA_API_KEY_ID: "only-key" });
  assert.equal(partial.alpacaConfigured, false);

  const complete = loadServerConfig({
    ALPACA_API_KEY_ID: "key-123",
    ALPACA_API_SECRET_KEY: "secret-456",
  });
  assert.equal(complete.alpacaConfigured, true);
  assert.doesNotMatch(JSON.stringify(complete), /key-123|secret-456/);
  assert.equal(
    redactSecrets("bad key-123 secret-456", [
      complete.alpacaKeyId,
      complete.alpacaSecretKey,
    ]),
    "bad [REDACTED] [REDACTED]",
  );
});

test("SEC contact remains server-only and is omitted from accidental serialization", () => {
  const contact = "HalalStockTerminal/0.1 private-contact@example.invalid";
  const config = loadServerConfig({
    SEC_USER_AGENT: contact,
    NEXT_PUBLIC_SEC_USER_AGENT: "must-never-be-used@example.invalid",
  });

  assert.equal(config.secUserAgent, contact);
  assert.doesNotMatch(JSON.stringify(config), /private-contact|must-never-be-used|SEC_USER_AGENT/i);
});
