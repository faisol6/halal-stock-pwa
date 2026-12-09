import assert from "node:assert/strict";
import test from "node:test";

import { createDiscoveryUniverseLoader } from "./discovery-universe.ts";

test("priority research tickers lead the SEC universe without duplicates", async () => {
  const load = createDiscoveryUniverseLoader({
    priorityTickers: ["VICR", "AXTI"],
    listCatalog: async () => ["AAPL", "VICR", "MSFT"],
  });

  assert.deepEqual(await load(), ["VICR", "AXTI", "AAPL", "MSFT"]);
});

test("priority research tickers remain scannable when the SEC catalog is offline", async () => {
  const load = createDiscoveryUniverseLoader({
    priorityTickers: ["VICR", "AXTI"],
    listCatalog: async () => {
      throw new Error("SEC unavailable");
    },
  });

  assert.deepEqual(await load(), ["VICR", "AXTI"]);
});

test("an outage preserves the saved universe and news symbols must match the catalog", async()=>{
  const load=createDiscoveryUniverseLoader({priorityTickers:["VICR"],listCatalog:async()=>{throw new Error("offline");},loadSaved:async()=>["VICR","NEW","OTHER"],listNewsTickers:async()=>["NEW","FAKE"]});
  assert.deepEqual(await load(),["NEW","VICR","OTHER"]);
});
test("confirmed country exclusions cannot return through priority or saved fallback queues",async()=>{
 const proof={ticker:"NEW",cik:"0000000001",country:"IL" as const,basis:"INCORPORATION" as const,reason:"SEC country Israel",sourceUrl:"https://data.sec.gov/submissions/CIK0000000001.json",checkedAt:"2026-10-01T00:00:00Z"};
 const load=createDiscoveryUniverseLoader({priorityTickers:["NEW"],listCatalog:async()=>{throw Error("offline");},loadSaved:async()=>["NEW","AAA"],exclusions:async()=>[proof]});
 assert.deepEqual(await load(),["AAA"]);
});
