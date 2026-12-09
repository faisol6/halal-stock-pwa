import assert from "node:assert/strict";
import test from "node:test";
import { buildPriceZones } from "./price-zones.ts";
import type { OhlcvBar } from "../types/market.ts";
const bars:OhlcvBar[]=Array.from({length:80},(_,i)=>{const close=50+Math.sin(i/3)*8+i*.08;return {date:new Date(Date.UTC(2026,5,i+1)).toISOString(),open:close,high:close+1,low:close-1,close,volume:10000};});
test("support stages descend below reference price and resistances come from observed bars",()=>{
  const result=buildPriceZones(bars,55);assert.equal(result.status,"ready");if(result.status!=="ready")return;
  assert.ok(result.supports.length>0&&result.supports.length<=3);assert.ok(result.resistances.length>0&&result.resistances.length<=3);
  result.supports.forEach((zone,i)=>{assert.ok(zone.center<55);if(i)assert.ok(zone.center<result.supports[i-1].center);assert.ok(zone.evidence.length>0);});
  result.resistances.forEach((zone)=>assert.ok(zone.center>55));if(result.invalidation!==null){assert.ok(result.invalidation<result.supports.at(-1)!.low);assert.ok((55-result.invalidation)/55<=.2);}
});
test("insufficient and invalid bars yield no invented levels",()=>{
  assert.equal(buildPriceZones([],55).status,"insufficient");assert.equal(buildPriceZones(bars,NaN).status,"insufficient");assert.equal(buildPriceZones([...bars,{...bars[0],close:Infinity}],55).status,"insufficient");
});
test("breakout above all observed prices explicitly has no historical overhead resistance",()=>{
  const result=buildPriceZones(bars,100);assert.equal(result.status,"ready");if(result.status==="ready")assert.deepEqual(result.resistances,[]);
});
test("adjacent stages do not overlap even when several pivots form one cluster",()=>{
  const clustered=Array.from({length:100},(_,i)=>({date:new Date(Date.UTC(2026,0,i+1)).toISOString(),open:100,close:100,high:101,low:i===10?80:i===20?79.3:i===30?78.6:99,volume:10000}));
  for(const [input,price] of [[bars,45],[bars,50],[bars,55],[bars,60],[bars,70],[clustered,100]] as const){
    const result=buildPriceZones([...input],price);assert.equal(result.status,"ready");if(result.status!=="ready")continue;
    result.supports.forEach((zone,i)=>{if(i)assert.ok(zone.high<result.supports[i-1].low,"support stages overlap");});
    result.resistances.forEach((zone,i)=>{if(i)assert.ok(zone.low>result.resistances[i-1].high,"resistance stages overlap");});
  }
});
test("a chain of nearby pivots cannot merge into one unbounded price zone",()=>{
  const dense=Array.from({length:200},(_,i)=>{const close=30+Math.sin(i/2)*3+i*.03;return {date:new Date(Date.UTC(2025,0,i+1)).toISOString(),open:close,close,high:close+1,low:close-1,volume:1000};});
  const result=buildPriceZones(dense,90);assert.equal(result.status,"ready");if(result.status!=="ready")return;
  assert.ok(result.supports.length>0);
  result.supports.forEach((zone)=>assert.ok(zone.high-zone.low<=zone.center*.081,"historical cluster is too wide"));
  assert.equal(result.invalidation,null,"distant old bases must not become a suggested stop for the current price");
});
