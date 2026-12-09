import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ProviderConfigurationError } from "../errors.ts";
import { SecProvider } from "./sec-provider.ts";

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));

test("SEC provider resolves CIK and requests official server endpoints", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const http = {
    async getJson<T>(url: URL, init?: RequestInit): Promise<T> {
      requests.push({ url: url.toString(), init });
      if (url.pathname.endsWith("company_tickers.json")) {
        return fixture("company-tickers.json") as T;
      }
      if (url.pathname.includes("submissions")) {
        return fixture("submissions.json") as T;
      }
      return fixture("companyfacts.json") as T;
    },
  };
  const provider = new SecProvider(
    http,
    "HalalStockTerminal/0.1 contact@example.com",
    () => new Date("2026-09-27T03:00:00.000Z"),
  );

  const company = await provider.resolveCompany("exmp");
  const submissions = await provider.getSubmissions(company.cik);
  const facts = await provider.getCompanyFacts(company.cik);

  assert.deepEqual(company, {
    cik: "0001234567",
    ticker: "EXMP",
    name: "Example Technology Corp",
  });
  assert.equal((submissions as { sicDescription: string }).sicDescription, "Computer Storage Devices");
  assert.equal((facts as { entityName: string }).entityName, "Example Technology Corp");
  assert.equal(requests[0]?.url, "https://www.sec.gov/files/company_tickers.json");
  assert.equal(requests[1]?.url, "https://data.sec.gov/submissions/CIK0001234567.json");
  assert.equal(
    requests[2]?.url,
    "https://data.sec.gov/api/xbrl/companyfacts/CIK0001234567.json",
  );
  for (const request of requests) {
    assert.equal(
      new Headers(request.init?.headers).get("user-agent"),
      "HalalStockTerminal/0.1 contact@example.com",
    );
  }
});

test("SEC provider fails explicitly before a request when user agent is missing", async () => {
  let calls = 0;
  const http = {
    async getJson<T>(): Promise<T> {
      calls += 1;
      return {} as T;
    },
  };
  const provider = new SecProvider(http, null);

  await assert.rejects(
    () => provider.resolveCompany("EXMP"),
    (error: unknown) => error instanceof ProviderConfigurationError,
  );
  assert.equal(calls, 0);
});

test("SEC provider returns a normalized Halal-input payload with provenance", async () => {
  const http = {
    async getJson<T>(url: URL): Promise<T> {
      if (url.pathname.endsWith("company_tickers.json")) {
        return fixture("company-tickers.json") as T;
      }
      if (url.pathname.includes("submissions")) {
        return fixture("submissions.json") as T;
      }
      return fixture("companyfacts.json") as T;
    },
  };
  const provider = new SecProvider(
    http,
    "HalalStockTerminal/0.1 contact@example.com",
    () => new Date("2026-09-27T03:00:00.000Z"),
  );

  const payload = await provider.getHalalInput("EXMP");

  assert.equal(payload.data.ticker, "EXMP");
  assert.equal(payload.data.debt.value, null);
  assert.ok(payload.data.financials?.debt);
  assert.equal(payload.provider, "SEC EDGAR");
  assert.equal(payload.fetchedAt, "2026-09-27T03:00:00.000Z");
  assert.equal(payload.isDelayed, false);
});

test("SEC provider loads the official company exchange universe without exposing its user agent", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const http = { async getJson<T>(url: URL, init?: RequestInit): Promise<T> { requests.push({ url:url.toString(), init }); return fixture("company-tickers-exchange.json") as T; } };
  const provider = new SecProvider(http, "HalalStockTerminal/0.1 private@example.invalid", () => new Date("2026-09-28T00:00:00.000Z"));

  const payload = await provider.listUniverse();

  assert.equal(requests[0]?.url, "https://www.sec.gov/files/company_tickers_exchange.json");
  assert.equal(payload.data[0]?.ticker, "NVDA");
  assert.equal(payload.sourceLabel, "SEC company tickers and exchanges (official)");
  assert.doesNotMatch(JSON.stringify(payload), /private@example\.invalid/);
});
