import test from "node:test";
import assert from "node:assert/strict";
import {measureEarlyMomentum} from "./early-momentum.ts";
import {testBars,testNow} from "./test-fixtures.ts";
test("closed-bar volume and return exact boundaries",()=>{
 assert.equal(measureEarlyMomentum(testBars(),testNow).eligible,true);
 for(const bars of [testBars().slice(-59),testBars(1.49),testBars(1.5,0),testBars(1.5,15.1)])assert.equal(measureEarlyMomentum(bars,testNow).eligible,false);
});
test("incomplete day is excluded and invalid series rejected",()=>{
 const bars=testBars();bars.push({...bars.at(-1)!,date:"2026-09-30T14:00:00Z",volume:999999});
 assert.equal(measureEarlyMomentum(bars,new Date("2026-09-30T22:00:00Z")).relativeVolume,1.5);
 assert.equal(measureEarlyMomentum([...testBars(),testBars()[0]],testNow).eligible,false);
 const zero=testBars().map(b=>({...b,volume:0}));assert.equal(measureEarlyMomentum(zero,testNow).relativeVolume,null);
 assert.ok(measureEarlyMomentum(testBars(2,100),testNow).reviewReasons.length);
});
