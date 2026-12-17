// Calendar helpers in Korea Standard Time (UTC+9, no daylight saving).
// Dates are ISO strings: "YYYY-MM-DD"; months are "YYYY-MM".

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** Date and hour in Korea for an instant. */
export function kstParts(now: Date): { date: string; hour: number } {
  const k = new Date(now.getTime() + KST_OFFSET_MS);
  return { date: k.toISOString().slice(0, 10), hour: k.getUTCHours() };
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Inclusive list of dates from `from` to `to`. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function compact(date: string): string {
  return date.replace(/-/g, "");
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function addMonths(ym: string, months: number): string {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + months;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** Inclusive list of months from `from` to `to`. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

export function lastDayOfMonth(ym: string): string {
  return addDays(`${addMonths(ym, 1)}-01`, -1);
}

/** Monday–Friday. */
export function isWeekday(date: string): boolean {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6;
}

/** The latest weekday on or before `date`. */
export function lastWeekday(date: string): string {
  let d = date;
  while (!isWeekday(d)) d = addDays(d, -1);
  return d;
}
