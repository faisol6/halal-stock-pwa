import assert from "node:assert/strict";
import test from "node:test";
import { scoreRadar } from "./radar-scoring.ts";
import type { DiscoveryMetrics } from "../types/discovery.ts";
import type { HalalAssessment } from "./halal.ts";
const metrics:DiscoveryMetrics={averageDollarVolume20d:5e6,relativeVolume:2,drawdownFrom52WeekHighPct:-35,atrPercent14:5,gapPercent:1,breakoutPercent20d:1,return5d:4,return20d:5,emaAlignment:"BULLISH",rsi14:55,macdHistogram:1,dataComplete:true,missing:[]};
const halal:HalalAssessment={ticker:"NEW",status:"PASS",criteria:[],standard:"test",disclaimer:"test"};
test("news drives ranking while rumours and negative events cannot produce a buy-ready rank",()=>{
  const withNews=scoreRadar(metrics,halal,{strength:.8,negativeRisk:false,events:[]});
  const without=scoreRadar(metrics,halal,{strength:0,negativeRisk:false,events:[]});
  assert.equal(withNews.score-without.score,24);assert.equal(withNews.components.reduce((sum,c)=>sum+c.weight,0),100);
  assert.ok(scoreRadar(metrics,halal,{strength:.8,negativeRisk:true,events:[]}).score<without.score);
});
test("falling deeply alone does not count as recovery and missing finances earn no invented points",()=>{
  const result=scoreRadar({...metrics,return5d:-15,emaAlignment:"BEARISH",macdHistogram:-1},halal,{strength:0,negativeRisk:false,events:[]});
  assert.equal(result.components[1].score,0);assert.equal(result.components[2].score,0);assert.match(result.waitFor,/รอ/);
});
