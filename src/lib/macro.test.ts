import assert from "node:assert/strict";
import test from "node:test";
import { buildMacroView, firstFriday, parseBls, BLS_SERIES } from "./macro.ts";

// Same shape as the BLS v1 API response; values are illustrative.
function series(id: string, values: [number, number, number][]) {
  return { seriesID: id, data: values.map(([year, month, value]) => ({ year: String(year), period: `M${String(month).padStart(2, "0")}`, value: String(value) })) };
}
const months = (start: number, count: number, fn: (i: number) => number): [number, number, number][] =>
  Array.from({ length: count }, (_, i) => { const m = start + i; return [2025 + Math.floor((m - 1) / 12), ((m - 1) % 12) + 1, fn(i)]; });

const response = { status: "REQUEST_SUCCEEDED", Results: { series: [
  series(BLS_SERIES.cpi, months(1, 22, (i) => 300 * 1.003 ** i)),
  series(BLS_SERIES.core, months(1, 22, (i) => 310 * 1.0025 ** i)),
  series(BLS_SERIES.payrolls, months(1, 22, (i) => 159000 + i * 100)),
  series(BLS_SERIES.unemployment, months(1, 22, () => 4.1)),
  { seriesID: BLS_SERIES.cpi.replace("SA0", "XYZ"), data: [{ year: "2026", period: "M13", value: "1" }] },
] } };

test("BLS data becomes inflation and jobs figures with plain Thai reading", () => {
  const view = buildMacroView(parseBls(response));
  assert.equal(view.inflation?.month, "ต.ค. 2569");
  assert.equal(view.inflation?.headlineYoY, 3.7);
  assert.match(view.inflation?.vsTarget ?? "", /สูงกว่าเป้าหมาย 2%/);
  assert.equal(view.jobs?.payrollChangeK, 100);
  assert.equal(view.jobs?.avg3mK, 100);
  assert.equal(view.jobs?.unemployment, 4.1);
  assert.ok(view.reading.some((line) => line.includes("+100 พันตำแหน่ง")));
});

test("a missing prior-year month falls back to the latest comparable month and says so", () => {
  const gap = structuredClone(response);
  gap.Results.series[0].data = gap.Results.series[0].data.filter((d) => !(d.year === "2025" && d.period === "M10"));
  const view = buildMacroView(parseBls(gap));
  assert.equal(view.inflation?.month, "ก.ย. 2569");
  assert.match(view.inflation?.gapNote ?? "", /ไม่มีตัวเลขเดือนเดียวกันของปีก่อน/);
});

test("next releases are estimates from the usual pattern", () => {
  assert.equal(firstFriday(2026, 12), "2026-12-04");
  const view = buildMacroView(parseBls(response));
  assert.match(view.nextReleases[0].estimate, /2026-12-04/);
  assert.match(view.nextReleases[1].estimate, /ราวกลางเดือน ธ.ค. 2569/);
  assert.deepEqual(buildMacroView({}).nextReleases, []);
});
