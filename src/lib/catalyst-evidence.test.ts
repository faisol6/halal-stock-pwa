import assert from "node:assert/strict";
import test from "node:test";
import { assessCatalysts } from "./catalyst-evidence.ts";
import type { Catalyst } from "../types/news.ts";
const now=new Date("2026-09-28T12:00:00Z");
const article=(headline:string,extra:Partial<Catalyst>={}):Catalyst=>({id:"one",headline,summary:"",publishedAt:"2026-09-28T11:00:00Z",source:"Reuters",sourceUrl:"https://www.reuters.com/example",tickers:["NBIS"],category:"PARTNERSHIP",sentiment:"NEUTRAL",impact:"MEDIUM",hot:false,...extra});
test("confirmed event wording ranks above rumours and preserves the source",()=>{
  const result=assessCatalysts([article("NVIDIA announces $2 billion investment in Nebius")],"NBIS",now);
  assert.ok(result.strength>0.5);assert.equal(result.events[0].confidence,"REPORTED");assert.equal(result.events[0].sourceUrl,"https://www.reuters.com/example");
  const rumour=assessCatalysts([article("NVIDIA may invest in Nebius, sources speculate")],"NBIS",now);
  assert.equal(rumour.strength,0);assert.equal(rumour.events[0].confidence,"UNCONFIRMED");
});
test("old, future, unrelated and invalid-timestamp news cannot contribute",()=>{
  for(const extra of [{publishedAt:"2026-08-01T00:00:00Z"},{publishedAt:"2026-09-29T00:00:00Z"},{publishedAt:"invalid"},{tickers:["OTHER"]}]){
    assert.equal(assessCatalysts([article("Company wins major contract",extra)],"NBIS",now).strength,0);
  }
});
test("duplicate articles do not amplify scores and news decays",()=>{
  const item=article("Company wins major contract");const one=assessCatalysts([item],"NBIS",now);
  assert.equal(assessCatalysts([item,{...item,id:"syndicated"}],"NBIS",now).strength,one.strength);
  assert.ok(assessCatalysts([{...item,publishedAt:"2026-09-24T12:00:00Z"}],"NBIS",now).strength<one.strength);
});
test("trial failures and dilution override positive growth vocabulary",()=>{
  const result=assessCatalysts([article("Company reports growth but cancer trial failed primary endpoint")],"NBIS",now);
  assert.equal(result.strength,0);assert.ok(result.negativeRisk);assert.equal(result.events[0].direction,"NEGATIVE");
});
test("trial results never claim FDA approval and opinions do not become events",()=>{
  const result=assessCatalysts([article("Cancer vaccine meets primary endpoint in phase 3 trial")],"NBIS",now);
  assert.equal(result.events[0].eventType,"CLINICAL_RESULT");assert.ok(result.strength>0);
  assert.equal(assessCatalysts([article("Is Nebius a buy before explosive AI growth?")],"NBIS",now).strength,0);
});
test("recent price crashes and newly covered material events block Radar like the buy-zone checklist",()=>{
  const crash=assessCatalysts([article("Nebius Stock Plunges 12% as AI Fears Deepen")],"NBIS",now);
  assert.ok(crash.negativeRisk);assert.equal(crash.events[0].eventType,"PRICE_PRESSURE");
  const old=assessCatalysts([article("Nebius Stock Plunges 12% as AI Fears Deepen",{publishedAt:"2026-09-24T12:00:00Z"})],"NBIS",now);
  assert.equal(old.negativeRisk,false);
  const guidance=assessCatalysts([article("Nebius cuts full-year guidance")],"NBIS",now);
  assert.ok(guidance.negativeRisk);assert.equal(guidance.events[0].eventType,"MATERIAL_RISK");
});
test("pending FDA decisions do not count as completed approvals",()=>{
  for(const headline of ["XYZ FDA approval decision scheduled for next month","XYZ awaits FDA approval decision tomorrow","XYZ seeks FDA approval","XYZ FDA approval decision is pending"]){
    const result=assessCatalysts([article(headline)],"NBIS",now);assert.equal(result.strength,0,headline);assert.notEqual(result.events[0].direction,"POSITIVE");
  }
  assert.ok(assessCatalysts([article("FDA approves XYZ treatment")],"NBIS",now).strength>0);
  assert.ok(assessCatalysts([article("XYZ receives FDA approval for treatment")],"NBIS",now).strength>0);
});
