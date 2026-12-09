import assert from "node:assert/strict";
import test from "node:test";
import { buildCalendar, nyTimeToIso } from "./event-calendar.ts";

test("New York times convert to UTC with daylight saving", () => {
  assert.equal(nyTimeToIso("2026-12-09", 14), "2026-12-09T19:00:00.000Z");
  assert.equal(nyTimeToIso("2026-07-10", 8, 30), "2026-07-10T12:30:00.000Z");
});

test("events are merged, sorted by date, past ones dropped and estimates labelled", () => {
  const events = buildCalendar({
    now: new Date("2026-11-29T15:00:00Z"),
    fed: [{ start: "2026-12-08", end: "2026-12-09", sep: true }, { start: "2026-10-27", end: "2026-10-28", sep: false }],
    macro: [{ kind: "CPI", name: "CPI", date: "2026-12-14" }, { kind: "JOBS", name: "Jobs", date: "2026-12-04" }],
    earnings: [
      { ticker: "NVDA", held: true, status: "SCHEDULED", date: "2026-12-01", windowStart: "2026-12-01", windowEnd: "2026-12-01" },
      { ticker: "FAR", held: false, status: "ESTIMATED", date: "2027-03-01", windowStart: "2027-02-22", windowEnd: "2027-03-08" },
    ],
  });
  assert.deepEqual(events.map((e) => e.id), ["earn-NVDA-2026-12-01", "JOBS-2026-12-04", "fed-2026-12-09", "CPI-2026-12-14"]);
  assert.equal(events[0].daysUntil, 2);
  assert.equal(events[0].impact, "HIGH");
  assert.equal(events[1].estimated, true);
  assert.equal(events[2].releaseAt, "2026-12-09T19:00:00.000Z");
  assert.equal(events[2].endDate, "2026-12-09");
});

test("an estimated earnings window that has started stays on the calendar", () => {
  const [event] = buildCalendar({ now: new Date("2026-11-29T15:00:00Z"), fed: [], macro: [],
    earnings: [{ ticker: "ABC", held: false, status: "ESTIMATED", date: "2026-12-02", windowStart: "2026-11-25", windowEnd: "2026-12-09" }] });
  assert.equal(event.date, "2026-11-25");
  assert.equal(event.daysUntil, 0);
});
