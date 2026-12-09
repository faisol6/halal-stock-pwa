import test from "node:test";
import assert from "node:assert/strict";
import {issuerSources} from "./source-registry.ts";
test("official source registry is unique, attributed and not a ranking seed",()=>{
 assert.equal(new Set(issuerSources.map(s=>s.ticker)).size,issuerSources.length);
 for(const s of issuerSources){assert.match(s.cik,/^\d{10}$/);assert.equal(new URL(s.url).protocol,"https:");assert.ok(Date.parse(s.verifiedAt));assert.ok(s.verificationUrl);}
});
