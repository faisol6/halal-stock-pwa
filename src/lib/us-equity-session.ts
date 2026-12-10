const pad = (value: number) => String(value).padStart(2, "0");
const keyFor = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;
const asUtcDate = (key: string) => new Date(`${key}T12:00:00Z`);
const addDays = (key: string, amount: number) => {
  const date = asUtcDate(key);
  date.setUTCDate(date.getUTCDate() + amount);
  return keyFor(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};
const weekday = (key: string) => asUtcDate(key).getUTCDay();

function observedFixedHoliday(year: number, month: number, day: number): string {
  const key = keyFor(year, month, day);
  if (weekday(key) === 6) return addDays(key, -1);
  if (weekday(key) === 0) return addDays(key, 1);
  return key;
}

function nthWeekday(year: number, month: number, target: number, nth: number): string {
  const first = keyFor(year, month, 1);
  const day = 1 + ((target - weekday(first) + 7) % 7) + (nth - 1) * 7;
  return keyFor(year, month, day);
}

function lastWeekday(year: number, month: number, target: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = keyFor(year, month, lastDay);
  return keyFor(year, month, lastDay - ((weekday(last) - target + 7) % 7));
}

function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return keyFor(year, month, day);
}

export function usEquityHolidays(year: number): ReadonlySet<string> {
  return new Set([
    observedFixedHoliday(year, 1, 1),
    observedFixedHoliday(year + 1, 1, 1),
    nthWeekday(year, 1, 1, 3),
    nthWeekday(year, 2, 1, 3),
    addDays(easterSunday(year), -2),
    lastWeekday(year, 5, 1),
    observedFixedHoliday(year, 6, 19),
    observedFixedHoliday(year, 7, 4),
    nthWeekday(year, 9, 1, 1),
    nthWeekday(year, 11, 4, 4),
    observedFixedHoliday(year, 12, 25),
  ]);
}

function easternParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(value.year),
    month: Number(value.month),
    day: Number(value.day),
    weekday: value.weekday,
    hour: Number(value.hour),
    minute: Number(value.minute),
  };
}

export function isUsEquityMarketOpen(date: Date): boolean {
  const parts = easternParts(date);
  const key = keyFor(parts.year, parts.month, parts.day);
  if (parts.weekday === "Sat" || parts.weekday === "Sun") return false;
  if (usEquityHolidays(parts.year).has(key)) return false;
  const thanksgiving = nthWeekday(parts.year, 11, 4, 4);
  const earlyClose = key === addDays(thanksgiving, 1) || key === keyFor(parts.year, 7, 3) || key === keyFor(parts.year, 12, 24);
  const minutes = parts.hour * 60 + parts.minute;
  return minutes >= 9 * 60 + 30 && minutes < (earlyClose ? 13 * 60 : 16 * 60);
}

/** True during US pre-market (04:00 ET), regular hours, and after-hours (until 20:00 ET / 17:00 ET on early close). */
export function isUsEquityExtendedOrOpen(date: Date): boolean {
  const parts = easternParts(date);
  const key = keyFor(parts.year, parts.month, parts.day);
  if (parts.weekday === "Sat" || parts.weekday === "Sun") return false;
  if (usEquityHolidays(parts.year).has(key)) return false;
  const thanksgiving = nthWeekday(parts.year, 11, 4, 4);
  const earlyClose = key === addDays(thanksgiving, 1) || key === keyFor(parts.year, 7, 3) || key === keyFor(parts.year, 12, 24);
  const minutes = parts.hour * 60 + parts.minute;
  return minutes >= 4 * 60 && minutes < (earlyClose ? 17 * 60 : 20 * 60);
}
