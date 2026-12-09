import assert from "node:assert/strict";
import test from "node:test";

import { TerminalApiClient, TerminalApiError } from "./terminal-api-client.ts";

const envelope = { data:[], meta:{ provider:"test", sourceLabel:"test", marketTime:null, fetchedAt:"2026-09-27T10:00:00Z", cacheAgeMs:0, isDelayed:false, status:"LIVE", warning:null, errorReason:null } };

test("client URL-encodes parameters and parses envelopes", async () => {
  let requested = "";
  const client = new TerminalApiClient(async (input) => { requested = String(input); return Response.json(envelope); });
  const result = await client.searchStocks("A&B");
  assert.match(requested, /q=A%26B/);
  assert.equal(result.meta.status, "LIVE");
});

test("client forwards abort signals", async () => {
  const controller = new AbortController();
  const client = new TerminalApiClient(async (_input, init) => {
    assert.equal(init?.signal, controller.signal);
    throw new DOMException("Aborted", "AbortError");
  });
  await assert.rejects(client.getQuote("AAPL", controller.signal), { name:"AbortError" });
});

test("client binds browser fetch to its global receiver", async () => {
  const receiverFetch = async function (this: unknown) {
    assert.equal(this, globalThis);
    return Response.json(envelope);
  } as typeof fetch;
  await new TerminalApiClient(receiverFetch).getWatchlist();
});

test("client rejects malformed, non-JSON, and non-success responses", async () => {
  await assert.rejects(new TerminalApiClient(async()=>new Response("html")).getWatchlist(), TerminalApiError);
  await assert.rejects(new TerminalApiClient(async()=>Response.json({ hello:"world" })).getWatchlist(), TerminalApiError);
  await assert.rejects(new TerminalApiClient(async()=>Response.json({error:"bad"},{status:503})).getWatchlist(), TerminalApiError);
  await assert.rejects(new TerminalApiClient(async()=>Response.json({...envelope,meta:{status:"LIVE"}})).getWatchlist(),TerminalApiError);
  await assert.rejects(new TerminalApiClient(async()=>Response.json({...envelope,data:{ticker:"AAPL"}})).getQuote("AAPL"),TerminalApiError);
});

test("client searches the SEC universe and validates catalog fields", async () => {
  let requested = "";
  const result = { ticker:"NVDA", name:"NVIDIA Corporation", cik:"0001045810", exchange:"NASDAQ", securityType:"COMMON_STOCK", eligibility:"ELIGIBLE", reason:null, price:null, changePercent:null, marketCap:null, volume:null, currency:"USD", catalogSource:"SEC" };
  const client = new TerminalApiClient(async (input) => { requested = String(input); return Response.json({ ...envelope, data:[result] }); });

  const response = await client.searchUniverse("nvidia");

  assert.match(requested, /universe\/search\?q=nvidia/);
  assert.equal(response.data?.[0].ticker, "NVDA");
});

test("client sends watchlist add, remove, and reorder JSON methods", async () => {
  const requests: Array<{ url:string; method:string; body:unknown }> = [];
  const client = new TerminalApiClient(async (input, init) => {
    requests.push({ url:String(input), method:init?.method ?? "GET", body:init?.body ? JSON.parse(String(init.body)) : null });
    return Response.json(envelope);
  });

  await client.addWatchlistTicker("nvda");
  await client.removeWatchlistTicker("NVDA");
  await client.reorderWatchlist(["MSFT", "AAPL"]);

  assert.deepEqual(requests.map(({ method,body })=>({method,body})), [
    { method:"POST", body:{ ticker:"NVDA" } },
    { method:"DELETE", body:{ ticker:"NVDA" } },
    { method:"PATCH", body:{ tickers:["MSFT","AAPL"] } },
  ]);
});

test("client exposes discovery status, controls, and categories",async()=>{const requests:Array<{url:string;method:string;body:unknown}>=[];const progress={runId:"r",universeFingerprint:"f",total:10,completed:2,startedAt:"2026-09-28T00:00:00Z",updatedAt:"2026-09-28T00:01:00Z",cursor:2,failures:{},state:"RUNNING",oldestSourceTime:null};const client=new TerminalApiClient(async(input,init)=>{requests.push({url:String(input),method:init?.method??"GET",body:init?.body?JSON.parse(String(init.body)):null});return Response.json({...envelope,data:String(input).includes("candidates")?[]:progress});});await client.getDiscoveryStatus();await client.runDiscovery("step",5);await client.getDiscoveryCandidates("MOMENTUM");assert.deepEqual(requests.map((item)=>item.method),["GET","POST","GET"]);assert.deepEqual(requests[1].body,{action:"step",batchSize:5});assert.match(requests[2].url,/category=MOMENTUM/);});
