import assert from "node:assert/strict";
import test from "node:test";
import { buildFedOutlook, fedReactionStats, meetingDates, parseFomcCalendar, parseFomcStatement, parseFraction, type FedDecision } from "./fed.ts";
import type { OhlcvBar } from "../types/market.ts";

// Same structure as federalreserve.gov/monetarypolicy/fomccalendars.htm (Nov 2026).
const row = (month: string, date: string, statement?: string) => `<div class="row fomc-meeting"><div class="fomc-meeting__month col-xs-5"><strong>${month}</strong></div><div class="fomc-meeting__date col-xs-4">${date}</div>${statement ? `<a href="/newsevents/pressreleases/${statement}.htm">HTML</a>` : ""}</div>`;
const calendar = `<h4><a id="42828">2026 FOMC Meetings</a></h4>${row("September", "15-16*", "monetary20260916a")}${row("October", "27-28", "monetary20261028a")}${row("December", "8-9*")}
<h4><a id="45694">2027 FOMC Meetings</a></h4>${row("January", "26-27")}${row("Apr/May", "30-1")}`;
const statement = (sentence: string, extra = "") => `<html><body><p>The Federal Open Market Committee approved the following statement for release by a 10 &#8211; 2 vote:</p><p>${sentence}</p><p>${extra}</p></body></html>`;

test("the official calendar becomes dated meetings with statement links and SEP flags", () => {
  const meetings = parseFomcCalendar(calendar);
  assert.deepEqual(meetings.map((m) => [m.start, m.end, m.sep, m.statementId]), [
    ["2026-09-15", "2026-09-16", true, "monetary20260916a"],
    ["2026-10-27", "2026-10-28", false, "monetary20261028a"],
    ["2026-12-08", "2026-12-09", true, null],
    ["2027-01-26", "2027-01-27", false, null],
    ["2027-04-30", "2027-05-01", false, null],
  ]);
});

test("fractions and non-breaking hyphens in statements are read correctly", () => {
  assert.equal(parseFraction("3-3/4"), 3.75);
  assert.equal(parseFraction("1/4"), 0.25);
  assert.equal(parseFraction("4"), 4);
  const cut = parseFomcStatement(statement("the Committee decided to lower the target range for the federal funds rate by 1/4 percentage point to 3-1/2 to 3&#8209;3/4 percent."), "monetary20251210a");
  assert.deepEqual([cut?.date, cut?.action, cut?.lower, cut?.upper, cut?.changeBp], ["2025-12-10", "CUT", 3.5, 3.75, -25]);
});

test("a hold with two named dissenters records one dissent per person", () => {
  const hold = parseFomcStatement(statement("The Committee decided to maintain the target range for the federal funds rate at 3-3/4 to 4 percent.", "Voting against the monetary policy action were Lisa D. Cook and Beth M. Hammack, who preferred to raise the target range for the federal funds rate by 1/4 percentage point at this meeting."), "monetary20261028a")!;
  assert.equal(hold.action, "HOLD");
  assert.equal(hold.votesFor, 10);
  assert.equal(hold.votesAgainst, 2);
  assert.deepEqual(hold.dissents.map((d) => [d.text.split(":")[0], d.preferred]), [["Lisa D. Cook", "RAISE"], ["Beth M. Hammack", "RAISE"]]);
  assert.equal(parseFomcStatement("<p>No rate sentence here.</p>", "monetary20261028a"), null);
});

const decision = (date: string, action: FedDecision["action"], lower: number, changeBp = 0, dissents: FedDecision["dissents"] = []): FedDecision => ({ date, action, lower, upper: lower + 0.25, changeBp, votesFor: null, votesAgainst: null, dissents, url: "" });
const history = [decision("2025-09-17", "CUT", 4, -25), decision("2025-12-10", "CUT", 3.5, -25), decision("2026-03-18", "RAISE", 3.75, 25), decision("2026-06-17", "HOLD", 3.75), decision("2026-09-16", "HOLD", 3.75), decision("2026-10-28", "HOLD", 3.75, 0, [{ preferred: "RAISE", text: "A" }, { preferred: "RAISE", text: "B" }])];

test("the outlook gives the current range, how long it held, the trend and dissent pressure", () => {
  const outlook = buildFedOutlook(parseFomcCalendar(calendar), history, new Date("2026-11-27T15:00:00Z"));
  assert.deepEqual(outlook.current, { lower: 3.75, upper: 4, since: "2026-03-18" });
  assert.equal(outlook.next?.daysUntil, 12);
  assert.equal(outlook.level, "CLEAR");
  assert.match(outlook.trend.label, /เปลี่ยนทิศเป็นขึ้นดอกเบี้ย .*หลังจากลดดอกเบี้ยมาก่อนหน้า · คงไว้ 3 ครั้งหลังจากนั้น/);
  assert.match(outlook.pressure ?? "", /2 คนอยากขึ้นดอกเบี้ย/);
  assert.match(outlook.message, /8–9 ธ.ค. 2569/);
});

test("the meeting window warns three days ahead and on the day itself", () => {
  const meetings = parseFomcCalendar(calendar);
  assert.equal(buildFedOutlook(meetings, history, new Date("2026-12-06T15:00:00Z")).level, "IMMINENT");
  assert.equal(buildFedOutlook(meetings, history, new Date("2026-12-09T15:00:00Z")).level, "TODAY");
  assert.equal(buildFedOutlook(meetings, history, new Date("2026-12-01T15:00:00Z")).level, "SOON");
  assert.equal(meetingDates("2027-04-30", "2027-05-01").includes(" – "), true);
});

test("reaction stats compare announcement-day moves with an ordinary day, using real closes only", () => {
  const bars: OhlcvBar[] = Array.from({ length: 60 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 8, 1 + i, 14, 30));
    const close = 100 + (date.toISOString().startsWith("2026-09-16") ? 3 : 0) + i * 0.01;
    return { date: date.toISOString(), open: close, high: close, low: close, close, volume: 1 };
  });
  const stats = fedReactionStats("SPY", bars, [decision("2026-09-16", "HOLD", 3.75), decision("2027-01-27", "HOLD", 3.75)])!;
  assert.equal(stats.samples, 1);
  assert.equal(stats.up, 1);
  assert.ok(stats.avgAbsMovePct > stats.normalAbsMovePct);
  assert.equal(stats.rows[0].date, "2026-09-16");
  assert.equal(fedReactionStats("SPY", bars.slice(0, 10), history), null);
});
