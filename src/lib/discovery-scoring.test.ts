import assert from "node:assert/strict";
import test from "node:test";
import type { HalalAssessment } from "./halal.ts";
import type { DataSourceMeta } from "../types/data-source.ts";
import type { DiscoveryMetrics } from "../types/discovery.ts";
import { CATEGORY_WEIGHTS, scoreDiscoveryCandidate, sortDiscoveryCandidates } from "./discovery-scoring.ts";

const metrics:DiscoveryMetrics={averageDollarVolume20d:5_000_000,relativeVolume:3,drawdownFrom52WeekHighPct:-35,atrPercent14:8,gapPercent:5,breakoutPercent20d:8,return5d:12,return20d:25,emaAlignment:"BULLISH",rsi14:65,macdHistogram:1,dataComplete:true,missing:[]};
const halal=(status:HalalAssessment["status"]):HalalAssessment=>({ticker:"TEST",standard:"test",status,criteria:[{key:"businessActivity",label:"Business",value:"ok",threshold:null,unit:"TEXT",status,explanation:"evidence",period:"2026",source:"SEC"}],disclaimer:"education"});
const meta=(status:DataSourceMeta["status"]="LIVE",provider="test"):DataSourceMeta=>({provider,sourceLabel:"test",marketTime:"2026-09-28T01:00:00Z",fetchedAt:"2026-09-28T01:01:00Z",cacheAgeMs:0,isDelayed:false,status,warning:null,errorReason:null});
const input=(overrides:Record<string,unknown>={})=>({ticker:"TEST",metrics,halal:halal("PASS"),halalMeta:meta("LIVE","SEC EDGAR"),positiveCatalystStrength:1,sourceMeta:[meta()],evaluatedAt:"2026-09-28T01:02:00Z",...overrides});

test("weights are pinned and every component stays bounded",()=>{
  assert.deepEqual(CATEGORY_WEIGHTS.QUALITY_CATALYST,[30,25,20,15,10]);
  assert.deepEqual(CATEGORY_WEIGHTS.DEEP_PULLBACK,[25,25,20,15,15]);
  assert.deepEqual(CATEGORY_WEIGHTS.MOMENTUM,[25,25,20,15,15]);
  assert.deepEqual(CATEGORY_WEIGHTS.SPECULATIVE,[25,25,20,15,15]);
  for(const result of scoreDiscoveryCandidate(input())){
    assert.ok(result.score>=65&&result.score<=100);
    for(const component of result.components)assert.ok(component.score>=0&&component.score<=component.weight);
    assert.ok(result.reasons.length>0);assert.ok(result.invalidationConditions.length>0);
    assert.doesNotMatch(JSON.stringify(result),/guarantee|will rise|will profit/i);
  }
});

test("hard routes block fail and downgrade review, stale, mock, illiquid, or incomplete evidence",()=>{
  assert.deepEqual(scoreDiscoveryCandidate(input({halal:halal("FAIL")})),[]);
  for(const override of [
    {halal:halal("REVIEW_REQUIRED")},
    {sourceMeta:[meta("STALE_CACHE")]},
    {sourceMeta:[meta("MOCK_FALLBACK")]},
    {halalMeta:meta("STALE_CACHE","SEC EDGAR")},
    {halalMeta:meta("MOCK_FALLBACK","mock")},
    {halalMeta:meta("LIVE","unknown")},
    {metrics:{...metrics,averageDollarVolume20d:500_000}},
    {metrics:{...metrics,dataComplete:false,missing:["return20d"]}},
  ])assert.ok(scoreDiscoveryCandidate(input(override)).every((result)=>result.actionability!=="ACTIONABLE"));
});

test("sub-dollar price is not a gate and tied results sort by ticker",()=>{
  const a=scoreDiscoveryCandidate(input({ticker:"AAA",price:0.25}));
  const z=scoreDiscoveryCandidate(input({ticker:"ZZZ",price:0.25}));
  assert.ok(a.some((result)=>result.actionability==="ACTIONABLE"));
  const sorted=sortDiscoveryCandidates([z[0],a[0]]);
  assert.deepEqual(sorted.map((item)=>item.ticker),["AAA","ZZZ"]);
});

test("candidate reasons expose the measured pullback, momentum, and volume",()=>{
  const result=scoreDiscoveryCandidate(input()).find((item)=>item.category==="DEEP_PULLBACK");
  assert.ok(result);
  assert.ok(result.reasons.some((reason)=>/ต่ำกว่าจุดสูงสุด 52 สัปดาห์ 35\.0%/.test(reason)));
  assert.ok(result.reasons.some((reason)=>/ผลตอบแทน 5 วัน \+12\.0%/.test(reason)));
  assert.ok(result.reasons.some((reason)=>/Relative volume 3\.00x/.test(reason)));
});
