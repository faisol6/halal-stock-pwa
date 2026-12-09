/**
 * US inflation and jobs from the official BLS data API. Release dates cannot be read
 * (bls.gov blocks automated access to its schedule), so the next release is an estimate
 * from the usual pattern and is always labelled as one.
 */
export const BLS_SERIES = {
  cpi: "CUUR0000SA0", // CPI-U all items, not seasonally adjusted (headline 12-month change)
  core: "CUUR0000SA0L1E", // CPI-U less food and energy, not seasonally adjusted
  cpiSa: "CUSR0000SA0", // CPI-U all items, seasonally adjusted (month-on-month change)
  payrolls: "CES0000000001", // Total nonfarm employment, thousands, seasonally adjusted
  unemployment: "LNS14000000", // Unemployment rate, seasonally adjusted
} as const;
export type SeriesKey = keyof typeof BLS_SERIES;
export interface Point { year: number; month: number; value: number }
export type SeriesMap = Partial<Record<SeriesKey, Point[]>>;

/** Read the BLS API response into monthly points, oldest first. Annual averages (M13) are dropped. */
export function parseBls(json: unknown): SeriesMap {
  const series = (json as { Results?: { series?: { seriesID?: string; data?: { year?: string; period?: string; value?: string }[] }[] } })?.Results?.series ?? [];
  const byId = Object.fromEntries(Object.entries(BLS_SERIES).map(([key, id]) => [id, key as SeriesKey]));
  const out: SeriesMap = {};
  for (const s of series) {
    const key = s.seriesID ? byId[s.seriesID] : undefined;
    if (!key) continue;
    const points = (s.data ?? []).flatMap((d) => {
      const month = Number(d.period?.replace(/^M/, ""));
      const value = Number(d.value);
      return /^M(0[1-9]|1[0-2])$/.test(d.period ?? "") && Number.isFinite(value) ? [{ year: Number(d.year), month, value }] : [];
    }).sort((a, b) => a.year - b.year || a.month - b.month);
    if (points.length) out[key] = points;
  }
  return out;
}

const key = (p: { year: number; month: number }) => p.year * 12 + p.month;
const find = (list: Point[] | undefined, year: number, month: number) => list?.find((p) => p.year === year && p.month === month) ?? null;
const round = (v: number, d = 1) => Number(v.toFixed(d));
const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const monthLabel = (p: { year: number; month: number }) => `${THAI_MONTHS[p.month - 1]} ${p.year + 543}`;

function yoy(list: Point[] | undefined, at: Point) {
  const prior = find(list, at.year - 1, at.month);
  const now = find(list, at.year, at.month);
  return prior && now ? round((now.value / prior.value - 1) * 100) : null;
}

/** First Friday of a month, as YYYY-MM-DD (the usual Employment Situation release day). */
export function firstFriday(year: number, month: number) {
  const d = new Date(Date.UTC(year, month - 1, 1));
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The 12th of a month, moved to Monday if it falls on a weekend: a rough CPI release estimate. */
export function midMonthWeekday(year: number, month: number) {
  const d = new Date(Date.UTC(year, month - 1, 12));
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export interface MacroView {
  inflation: { month: string; gapNote: string | null; headlineYoY: number | null; coreYoY: number | null; monthOnMonth: number | null; trend: { month: string; yoy: number | null }[]; direction: "UP" | "DOWN" | "FLAT" | null; vsTarget: string } | null;
  jobs: { month: string; payrollChangeK: number | null; avg3mK: number | null; unemployment: number | null; unemploymentChange: number | null; trend: { month: string; changeK: number | null; rate: number | null }[] } | null;
  /** `date` is an estimated release day (YYYY-MM-DD), 8:30 New York time. */
  nextReleases: { kind: "JOBS" | "CPI"; name: string; estimate: string; basis: string; date: string }[];
  reading: string[];
}

export function buildMacroView(map: SeriesMap): MacroView {
  const cpi = map.cpi, latestCpi = cpi?.at(-1);
  let inflation: MacroView["inflation"] = null;
  if (cpi && latestCpi) {
    const months = cpi.filter((p) => key(p) > key(latestCpi) - 12);
    const trend = months.map((p) => ({ month: monthLabel(p), yoy: yoy(cpi, p) }));
    // If the same month a year earlier is missing from BLS, use the latest month that can be compared.
    const comparable = [...cpi].reverse().find((p) => key(p) > key(latestCpi) - 12 && yoy(cpi, p) !== null) ?? latestCpi;
    const headlineYoY = yoy(cpi, comparable);
    const threeAgo = cpi.find((p) => key(p) === key(comparable) - 3);
    const before = threeAgo ? yoy(cpi, threeAgo) : null;
    const direction = headlineYoY === null || before === null ? null : headlineYoY - before > 0.2 ? "UP" : before - headlineYoY > 0.2 ? "DOWN" : "FLAT";
    const sa = map.cpiSa, saNow = sa ? find(sa, latestCpi.year, latestCpi.month) : null;
    const saPrev = sa ? sa.find((p) => key(p) === key(latestCpi) - 1) ?? null : null;
    inflation = {
      month: monthLabel(comparable), headlineYoY, coreYoY: yoy(map.core, comparable),
      gapNote: key(comparable) !== key(latestCpi) ? `ข้อมูลล่าสุดคือ ${monthLabel(latestCpi)} แต่ BLS ไม่มีตัวเลขเดือนเดียวกันของปีก่อน จึงคำนวณ 12 เดือนได้ถึง ${monthLabel(comparable)}` : null,
      monthOnMonth: saNow && saPrev ? round((saNow.value / saPrev.value - 1) * 100, 2) : null,
      trend, direction,
      vsTarget: headlineYoY === null ? "—" : headlineYoY > 2.5 ? `สูงกว่าเป้าหมาย 2% ของ Fed` : headlineYoY < 1.5 ? "ต่ำกว่าเป้าหมาย 2% ของ Fed" : "ใกล้เป้าหมาย 2% ของ Fed",
    };
  }
  const pay = map.payrolls, rate = map.unemployment, latestJobs = pay?.at(-1) ?? rate?.at(-1);
  let jobs: MacroView["jobs"] = null;
  if (latestJobs) {
    const change = (p: Point) => { const prev = pay?.find((q) => key(q) === key(p) - 1); const now = find(pay, p.year, p.month); return prev && now ? Math.round(now.value - prev.value) : null; };
    const recent = (pay ?? []).filter((p) => key(p) > key(latestJobs) - 12);
    const lastThree = recent.slice(-3).map(change).filter((v): v is number => v !== null);
    const rateNow = find(rate, latestJobs.year, latestJobs.month), ratePrev = rate?.find((p) => key(p) === key(latestJobs) - 1) ?? null;
    jobs = {
      month: monthLabel(latestJobs), payrollChangeK: change(latestJobs), avg3mK: lastThree.length === 3 ? Math.round(lastThree.reduce((a, b) => a + b, 0) / 3) : null,
      unemployment: rateNow?.value ?? null, unemploymentChange: rateNow && ratePrev ? round(rateNow.value - ratePrev.value) : null,
      trend: recent.map((p) => ({ month: monthLabel(p), changeK: change(p), rate: find(rate, p.year, p.month)?.value ?? null })),
    };
  }

  // Data for month M is released during month M+1. Estimates only — check bls.gov for the real date.
  const nextReleases: MacroView["nextReleases"] = [];
  if (latestJobs) {
    const target = { year: latestJobs.year + (latestJobs.month >= 11 ? 1 : 0), month: ((latestJobs.month + 1) % 12) + 1 };
    nextReleases.push({ kind: "JOBS", date: firstFriday(target.year, target.month), name: `การจ้างงาน (ข้อมูล ${monthLabel({ year: latestJobs.month === 12 ? latestJobs.year + 1 : latestJobs.year, month: (latestJobs.month % 12) + 1 })})`, estimate: `ราว ${firstFriday(target.year, target.month)} (วันศุกร์แรกของเดือน)`, basis: "ปกติประกาศวันศุกร์แรกของเดือนถัดไป บางครั้งเลื่อนเป็นศุกร์ที่สอง" });
  }
  if (latestCpi) {
    const nextMonth = { year: latestCpi.month === 12 ? latestCpi.year + 1 : latestCpi.year, month: (latestCpi.month % 12) + 1 };
    const release = { year: nextMonth.month === 12 ? nextMonth.year + 1 : nextMonth.year, month: (nextMonth.month % 12) + 1 };
    nextReleases.push({ kind: "CPI", date: midMonthWeekday(release.year, release.month), name: `เงินเฟ้อ CPI (ข้อมูล ${monthLabel(nextMonth)})`, estimate: `ราวกลางเดือน ${monthLabel(release)}`, basis: "ไม่มีวันตายตัว ปกติประมาณวันที่ 10–15" });
  }

  const reading: string[] = [];
  if (inflation?.headlineYoY != null) reading.push(`เงินเฟ้อ 12 เดือน ${inflation.headlineYoY}% — ${inflation.vsTarget}${inflation.direction === "UP" ? " และเร่งขึ้นใน 3 เดือนล่าสุด" : inflation.direction === "DOWN" ? " และชะลอลงใน 3 เดือนล่าสุด" : ""}`);
  if (inflation?.coreYoY != null) reading.push(`เงินเฟ้อพื้นฐาน (ไม่รวมอาหารและพลังงาน) ${inflation.coreYoY}% — Fed ดูตัวนี้ใกล้ชิดเพราะผันผวนน้อยกว่า`);
  if (jobs?.payrollChangeK != null) reading.push(`การจ้างงานนอกภาคเกษตรเดือนล่าสุด ${jobs.payrollChangeK >= 0 ? "+" : ""}${jobs.payrollChangeK.toLocaleString()} พันตำแหน่ง${jobs.avg3mK !== null ? ` (เฉลี่ย 3 เดือน ${jobs.avg3mK >= 0 ? "+" : ""}${jobs.avg3mK.toLocaleString()} พัน)` : ""}`);
  if (jobs?.unemployment != null) reading.push(`อัตราว่างงาน ${jobs.unemployment}%${jobs.unemploymentChange ? ` (${jobs.unemploymentChange > 0 ? "+" : ""}${jobs.unemploymentChange} จากเดือนก่อน)` : " (เท่าเดือนก่อน)"}`);
  return { inflation, jobs, nextReleases, reading };
}
