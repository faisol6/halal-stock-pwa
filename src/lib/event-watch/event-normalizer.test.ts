import test from "node:test";
import assert from "node:assert/strict";
import {normalizeOfficialDocument, mergeEventRevisions} from "./event-normalizer.ts";
import type {OfficialDocument} from "../../types/event-watch.ts";
import {latestEvents} from "./event-ranking.ts";
const now=new Date("2026-09-30T12:00:00Z");
const doc=(text:string, extra:Partial<OfficialDocument>={}):OfficialDocument=>({ticker:"TEST",cik:"0000000001",url:"https://www.sec.gov/Archives/test.htm",sourceKind:"SEC",publishedAt:"2026-09-29T12:00:00Z",fetchedAt:now.toISOString(),documentId:"filing-1",text,...extra});
test("scheduled decision is unknown, not a positive outcome",()=>{
 const events=normalizeOfficialDocument(doc("The FDA decision for ABC-123 is scheduled for October 15, 2026."),now);
 assert.equal(events.length,1);assert.equal(events[0].outcome,"UNKNOWN");assert.equal(events[0].lifecycle,"SCHEDULED");assert.equal(events[0].eventWindowStart,"2026-10-15");
});
test("expired schedule is not automatically a successful result",()=>{
 const events=normalizeOfficialDocument(doc("The FDA decision for ABC-123 is scheduled for September 15, 2026."),now);
 assert.equal(events[0].lifecycle,"EXPIRED_UNCONFIRMED");
});
test("month and quarter preserve precision; ambiguous fiscal dates need review",()=>{
 assert.equal(normalizeOfficialDocument(doc("Clinical results for ABC-123 are expected in October 2026."),now)[0].datePrecision,"MONTH");
 assert.equal(normalizeOfficialDocument(doc("Clinical results for ABC-123 are expected in Q4 2026."),now)[0].eventWindowEnd,"2026-12-31");
 assert.ok(normalizeOfficialDocument(doc("Clinical results for ABC-123 are expected in fiscal Q4 2026."),now)[0].reviewReasons.length);
});
test("missing or future publication and negation cannot enter scheduled events",()=>{
 assert.equal(normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026.",{publishedAt:"2027-01-01"}),now).length,0);
 assert.ok(normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026.",{publishedAt:null}),now)[0].reviewReasons.length);
 assert.equal(normalizeOfficialDocument(doc("FDA decision for ABC-123 is not scheduled for October 15, 2026."),now).length,0);
 assert.equal(normalizeOfficialDocument(doc("Study completion for ABC-123 expected October 15, 2026."),now).length,0);
});
test("duplicate sources retain firstSeen; cancellation and postponement retain revisions",()=>{
 const original=normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026."),now);
 const duplicate=normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026.",{documentId:"filing-2",url:"https://www.sec.gov/Archives/other.htm"}),new Date("2026-10-01T12:00:00Z"));
 const merged=mergeEventRevisions(original,duplicate,now);
 assert.equal(merged.length,1);assert.equal(merged[0].firstSeenAt,now.toISOString());assert.equal(merged[0].sourceReferences.length,2);
 const cancel=normalizeOfficialDocument(doc("FDA decision for ABC-123 cancelled October 15, 2026.",{documentId:"filing-3",publishedAt:"2026-09-30T11:00:00Z"}),now);
 assert.equal(mergeEventRevisions(original,cancel,now).at(-1)?.lifecycle,"CANCELLED");
 const postpone=normalizeOfficialDocument(doc("FDA decision for ABC-123 postponed to November 15, 2026.",{documentId:"filing-4",publishedAt:"2026-09-30T11:00:00Z"}),now);
 assert.equal(mergeEventRevisions(original,postpone,now).length,2);
});
test("different products do not merge and unidentifiable subjects require review",()=>{
 const a=normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026."),now);
 const b=normalizeOfficialDocument(doc("FDA decision for XYZ-456 scheduled October 15, 2026."),now);
 assert.equal(mergeEventRevisions(a,b,now).length,2);
 assert.ok(normalizeOfficialDocument(doc("FDA decision scheduled October 15, 2026."),now)[0].reviewReasons.length);
});

test("newest-first ingestion never resurrects a cancelled schedule; reinstatement is retained",()=>{
 const scheduled=normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026.",{publishedAt:"2026-09-20",documentId:"old"}),now);
 const cancelled=normalizeOfficialDocument(doc("FDA decision for ABC-123 cancelled October 15, 2026.",{publishedAt:"2026-09-29",documentId:"cancel"}),now);
 const merged=mergeEventRevisions([], [...cancelled,...scheduled],now);
 assert.equal(latestEvents(merged,now)[0].lifecycle,"CANCELLED");
 const reinstated=normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026.",{publishedAt:"2026-09-30T11:00:00Z",documentId:"new"}),now);
 const result=mergeEventRevisions(merged,reinstated,now);
 assert.equal(result.length,3);assert.equal(latestEvents(result,now)[0].lifecycle,"SCHEDULED");
 assert.equal(mergeEventRevisions(result,[...cancelled,...scheduled,...reinstated],now).length,3);
});

test("negated event verbs cannot become affirmative schedules",()=>{
 for(const sentence of ["The company will not report Q3 2026 financial results on October 15, 2026.","The company does not plan to launch its product on October 15, 2026."]){
 assert.equal(normalizeOfficialDocument(doc(sentence),now).length,0);
 }
});

test("explicit earnings dates are separate from fiscal reporting periods",()=>{
 for(const sentence of ["The company will report third quarter fiscal 2026 financial results on October 15, 2026.","The company will report Q3 2026 financial results for the quarter ended September 30, 2026 on October 15, 2026."]){
 const event=normalizeOfficialDocument(doc(sentence),now)[0];assert.equal(event.eventWindowStart,"2026-10-15");assert.deepEqual(event.reviewReasons,[]);
 }
 const ambiguous=normalizeOfficialDocument(doc("Q3 2026 financial results scheduled October 15, 2026 or October 16, 2026."),now)[0];
 assert.equal(ambiguous.eventWindowStart,null);
 assert.equal(normalizeOfficialDocument(doc("Q3 2026 financial results scheduled on October 15, 2026 or October 16, 2026."),now)[0].eventWindowStart,null);
});

test("saved arrival-order revision numbers cannot override publication chronology",()=>{
 const events=normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026.",{publishedAt:"2026-09-20"}),now);
 assert.equal(latestEvents([{...events[0],revision:7},{...events[0],id:"cancel",revision:1,publishedAt:"2026-09-29",lifecycle:"CANCELLED"}],now)[0].lifecycle,"CANCELLED");
});

test("matching state from a later source retains the latest publication",()=>{
 const original=normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026.",{publishedAt:"2026-09-20",documentId:"old"}),now);
 const repeat=normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026.",{publishedAt:"2026-09-29",documentId:"repeat"}),now);
 assert.equal(mergeEventRevisions(original,repeat,now)[0].publishedAt,"2026-09-29");
});

test("legacy parsed records remain saved but require rechecking before eligibility",()=>{
 const [event]=normalizeOfficialDocument(doc("FDA decision for ABC-123 scheduled October 15, 2026."),now);
 const legacy={...event} as typeof event & {normalizerVersion?:number};delete legacy.normalizerVersion;
 assert.ok(mergeEventRevisions([legacy],[],now)[0].reviewReasons.length);
});
