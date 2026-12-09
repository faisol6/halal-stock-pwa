import test from "node:test";
import assert from "node:assert/strict";
import {eventWatchEmptyMessage,formatEventWindow,acceptEventResponse,nextEventAction,eventFailureLabel,emptyCoverageText} from "./event-watch-model.ts";
import {emptyEventSnapshot} from "../../server/event-watch/file-event-store.ts";
import {testEvidence,testNow} from "../../lib/event-watch/test-fixtures.ts";
import type {EventWatchResult} from "../../types/event-watch.ts";
const result=():EventWatchResult=>({progress:emptyEventSnapshot(testNow).progress,cards:[],historicalCards:[],coverage:{companies:0,officialSources:0,documents:0,errors:[]}});
test("completed and failed rounds restart; unfinished rounds continue",()=>{
 assert.equal(nextEventAction("COMPLETED"),"start");assert.equal(nextEventAction("FAILED"),"start");
 assert.equal(nextEventAction("RUNNING"),"step");assert.equal(nextEventAction("PAUSED"),"resume");
});
test("source failures have distinct actionable Thai descriptions",()=>{
 assert.match(eventFailureLabel("Provider network access denied (EACCES)"),/สิทธิ์/);
 assert.match(eventFailureLabel("Provider circuit is temporarily open"),/พัก/);
 assert.match(eventFailureLabel("Provider HTTP 429"),/จำกัด/);
 assert.notEqual(eventFailureLabel("Provider network request failed"),eventFailureLabel("EACCES"));
});
test("empty copy distinguishes unstarted, success empty, source failure and stale evidence",()=>{
 const r=result();assert.match(eventWatchEmptyMessage(r,null),/ยังไม่ได้/);
 r.progress.state="COMPLETED";assert.match(eventWatchEmptyMessage(r,null),/ผ่าน/);
 r.progress.failed=1;assert.match(eventWatchEmptyMessage(r,null),/ดึง/);
 assert.match(eventWatchEmptyMessage(r,"offline"),/offline/);
});
test("event display retains uncertainty and precision without fabricated dates",()=>{
 const event=testEvidence().events.events[0];
 assert.match(formatEventWindow(event),/2026/);assert.match(formatEventWindow({...event,datePrecision:"MONTH",eventWindowStart:"2026-10-01",eventWindowEnd:"2026-10-31"}),/เดือน/);
 assert.match(formatEventWindow({...event,datePrecision:"QUARTER",eventWindowStart:"2026-10-01",eventWindowEnd:"2026-12-31"}),/ไตรมาส/);
 assert.match(formatEventWindow({...event,eventWindowStart:null,eventWindowEnd:null}),/ไม่ชัด/);
 assert.equal(acceptEventResponse(1,2,false),false);assert.equal(acceptEventResponse(2,2,true),false);assert.equal(acceptEventResponse(2,2,false),true);
});
test("an empty list says how little of the market was checked instead of implying none exist",()=>{
 const r=result();r.progress={...r.progress,cursor:40,total:7332};
 const text=emptyCoverageText(r,"DAILY");
 assert.match(text,/40 จาก 7,332 บริษัท \(0\.5%\)/);
 assert.match(text,/ยังสรุปไม่ได้ว่าทั้งตลาดไม่มี/);
 r.progress={...r.progress,cursor:7000};
 assert.doesNotMatch(emptyCoverageText(r,"WEEKLY"),/ยังสรุปไม่ได้/);
});
test("an old saved scan is called out as expired for the daily tab",()=>{
 const r=result();r.progress={...r.progress,cursor:40,total:7332,updatedAt:"2026-10-05T14:20:00Z"};
 assert.match(emptyCoverageText(r,"DAILY",new Date("2026-11-27T00:00:00Z")),/เก่า 52 วันแล้ว.*เริ่มรอบใหม่/);
 assert.doesNotMatch(emptyCoverageText({...r,progress:{...r.progress,updatedAt:"2026-11-26T20:00:00Z"}},"DAILY",new Date("2026-11-27T00:00:00Z")),/หมดอายุ/);
});
