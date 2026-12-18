// How two values are compared, shared by the morning screen and the insight
// so both always say the same change.

import { addDays } from "./kst.ts";

export function fmt(n: number, digits = 0): string {
  return n.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export type Change = { dir: "up" | "down" | "flat"; text: string };

/** Percentage change with one decimal; under 0.05% either way is flat. */
export function change(now: number | null | undefined, base: number | null | undefined): Change | null {
  if (now == null || base == null || base === 0) return null;
  const p = ((now - base) / base) * 100;
  if (Math.abs(p) < 0.05) return { dir: "flat", text: "– 0.0%" };
  return { dir: p > 0 ? "up" : "down", text: `${p > 0 ? "▲" : "▼"} ${fmt(Math.abs(p), 1)}%` };
}

type Dated = { date: string };

/** The last point on or before a date; points must be sorted by date. */
export function latestOnOrBefore<T extends Dated>(points: T[], date: string): T | null {
  let found: T | null = null;
  for (const p of points) {
    if (p.date > date) break;
    found = p;
  }
  return found;
}

/** The value to compare with: the closest point on or before `days` before the reference point's own date. */
export function baselineFor<T extends Dated>(points: T[], refDate: string, days: number): T | null {
  return latestOnOrBefore(points, addDays(refDate, -days));
}
