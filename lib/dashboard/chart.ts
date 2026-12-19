// Geometry-free chart rules: which points a period shows, the axis steps and the date labels.

import { addDays, addMonths, monthOf } from "@/supabase/functions/_shared/kst.ts";

import { md, ymLabel, ymd } from "./format";
import type { ChartSeries } from "./model";

export const DAY = 86_400_000;
export const time = (date: string) => Date.parse(`${date}T00:00:00Z`);
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

export type PlotPoint = { date: string; at: number; value: number; lastYear: number | null };
export type Plot = {
  from: number;
  to: number;
  points: PlotPoint[];
  /** Last year's line, moved forward a year; empty over periods longer than a year. */
  previous: { at: number; value: number }[];
  /** Set when the record starts well inside the chosen period. */
  startsAt: string | null;
  /** Set when the points are from more than one year, so a day needs its year. */
  years: boolean;
};

/** A start this much later than the period's is a short record, not just the gap before the first point. */
const SHORT_RECORD_DAYS = 20;

/** The points of the last `days` days. A shorter record is drawn over the full width. */
export function plotOf(series: ChartSeries, days: number): Plot | null {
  const to = time(series.end);
  const wanted = to - days * DAY;
  const shifted = series.points.map((p) => ({ at: time(addDays(p.date, 365)), value: p.value }));
  const near = (at: number) => {
    const reach = (series.monthly ? 5 : 4) * DAY;
    let best: { at: number; value: number } | null = null;
    for (const p of shifted) {
      const off = Math.abs(p.at - at);
      if (off <= reach && (!best || off < Math.abs(best.at - at))) best = p;
    }
    return best?.value ?? null;
  };
  const points = series.points
    .map((p) => ({ ...p, at: time(p.date) }))
    // two days' slack, so a month that starts as the period does is kept in leap years
    .filter((p) => p.at >= wanted - 2 * DAY && p.at <= to)
    .map((p) => ({ ...p, lastYear: near(p.at) }));
  if (points.length < 2) return null;
  const from = Math.max(wanted, points[0].at);
  const previous = days <= 365 ? shifted.filter((p) => p.at >= from - 2 * DAY && p.at <= to + 2 * DAY).map((p) => ({ ...p, at: Math.min(Math.max(p.at, from), to) })) : [];
  return { from, to, points, previous: previous.length > 1 ? previous : [], startsAt: from - wanted > SHORT_RECORD_DAYS * DAY ? points[0].date : null, years: points[0].date.slice(0, 4) !== points.at(-1)!.date.slice(0, 4) };
}

/** Longer than any market holiday, or a whole month left out of a monthly record. */
const GAP_DAYS = { daily: 20, monthly: 45 };

/** The points split where the record stops for a while, so no line is drawn over days without values. */
export function runs<T extends { at: number }>(points: T[], monthly: boolean): T[][] {
  const reach = (monthly ? GAP_DAYS.monthly : GAP_DAYS.daily) * DAY;
  const out: T[][] = [];
  points.forEach((p, i) => {
    if (i && p.at - points[i - 1].at <= reach) out.at(-1)!.push(p);
    else out.push([p]);
  });
  return out;
}

/** A point's month or day, with the year when the chart covers more than one. */
export function pointName(plot: Plot, monthly: boolean, date: string): string {
  return monthly ? ymLabel(date) : plot.years ? ymd(date) : md(date);
}

/** Round axis values around a range: steps of 1, 2, 2.5 or 5 times a power of ten. */
export function axisTicks(min: number, max: number): number[] {
  const raw = Math.max((max - min || Math.abs(max) * 0.1 || 1) / 3, 1);
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * unit).find((x) => x >= raw && Number.isInteger(x))!;
  const ticks: number[] = [];
  for (let v = Math.floor(min / step) * step; ; v += step) {
    ticks.push(v);
    if (v >= max) return ticks.length > 1 ? ticks : [...ticks, v + step];
  }
}

/** Up to four labels along the bottom: days for up to two months, then the first of months, and the starts of years over longer periods. */
export function dateLabels(plot: Plot, monthly: boolean, narrow: boolean): { at: number; text: string }[] {
  const span = (plot.to - plot.from) / DAY;
  if (!monthly && span <= 62) {
    const n = narrow ? 3 : 4;
    return Array.from({ length: n }, (_, i) => {
      const at = plot.from + ((plot.to - plot.from) * i) / (n - 1);
      const d = day(at);
      return { at, text: `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일` };
    });
  }
  const months: string[] = [];
  for (let m = monthOf(day(plot.from)); m <= monthOf(day(plot.to)); m = addMonths(m, 1)) if (time(`${m}-01`) >= plot.from) months.push(m);
  const withYear = span > 400;
  if (withYear) {
    const years: { at: number; text: string }[] = [];
    for (let y = Number(day(plot.from).slice(0, 4)); time(`${y}-01-01`) <= plot.to; y++) {
      const start = time(`${y}-01-01`);
      // a record that begins in January still stands for that whole year
      if (start >= plot.from - 31 * DAY) years.push({ at: Math.max(start, plot.from), text: `${narrow ? String(y).slice(2) : y}년` });
    }
    if (years.length > 1) return years;
  }
  const step = Math.max(1, withYear ? months.length - 1 : Math.ceil(months.length / 4));
  return months
    .filter((_, i) => (months.length - 1 - i) % step === 0)
    .map((m) => ({ at: time(`${m}-01`), text: `${withYear ? `${m.slice(2, 4)}년 ` : ""}${Number(m.slice(5, 7))}월` }));
}
