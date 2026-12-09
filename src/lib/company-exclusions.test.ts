import test from "node:test";
import assert from "node:assert/strict";
import {companyExclusion,parseSecCompanyExclusion} from "./company-exclusions.ts";

const now=new Date("2026-10-01T12:00:00Z");
const company={ticker:"NEW",cik:"0000000001"};
test("verified TEVA is excluded by symbol or issuer identity, not an unrelated issuer",()=>{
 assert.equal(companyExclusion("teva")?.cik,"0000818686");
 assert.ok(companyExclusion("ALIAS","818686"));
 assert.equal(companyExclusion("TEVA","0000000001"),null);
 assert.equal(companyExclusion("NVDA"),null);
});
test("SEC incorporation or principal business address provides direct country evidence",()=>{
 const incorporated=parseSecCompanyExclusion({cik:1,stateOfIncorporation:"L3"},company,now);
 assert.equal(incorporated?.basis,"INCORPORATION");
 assert.equal(incorporated?.country,"IL");
 assert.ok(incorporated?.sourceUrl.startsWith("https://data.sec.gov/submissions/"));
 const based=parseSecCompanyExclusion({cik:"0000000001",addresses:{business:{stateOrCountry:"L3"}}},company,now);
 assert.equal(based?.basis,"PRINCIPAL_BUSINESS_ADDRESS");
 assert.ok(companyExclusion("NEW",company.cik,based));
});
test("Illinois, partners, missing data and mismatched issuer identity are not country proof",()=>{
 for(const data of [{cik:1,stateOfIncorporation:"IL",addresses:{business:{stateOrCountry:"IL"}}},{cik:1,name:"Israel partner",stateOfIncorporation:"DE"},{cik:1},{cik:2,stateOfIncorporation:"L3"},{stateOfIncorporation:"L3"}])assert.equal(parseSecCompanyExclusion(data,company,now),null);
 const proof=parseSecCompanyExclusion({cik:1,stateOfIncorporation:"L3"},company,now);
 assert.equal(companyExclusion("OTHER","0000000002",proof),null);
});
