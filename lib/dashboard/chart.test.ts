import { describe, expect, it } from "vitest";

import { addDays } from "@/supabase/functions/_shared/kst.ts";

import { axisTicks, dateLabels, plotOf, pointName, runs } from "./chart";
import type { ChartSeries } from "./model";

const daily = (from: string, days: number): ChartSeries => ({
  title: "",
  short: "",
  monthly: false,
  end: addDays(from, days - 1),
  points: Array.from({ length: days }, (_, i) => ({ date: addDays(from, i), value: 600 + i })),
});

describe("trend charts", () => {
  it("steps the axis by round numbers that cover the values", () => {
    expect(axisTicks(651, 745)).toEqual([650, 700, 750]);
    expect(axisTicks(1180, 1530)).toEqual([1000, 1200, 1400, 1600]);
    expect(axisTicks(651, 651).length).toBeGreaterThan(1);
    for (const [a, b] of [[640, 645], [99, 101], [7068, 12435]]) {
      const t = axisTicks(a, b);
      expect(t[0]).toBeLessThanOrEqual(a);
      expect(t.at(-1)).toBeGreaterThanOrEqual(b);
      expect(t.every(Number.isInteger)).toBe(true);
    }
  });

  it("draws a short record over the full width and says when it starts", () => {
    const plot = plotOf(daily("2026-11-29", 19), 365)!;
    expect(plot.startsAt).toBe("2026-11-29");
    expect(plot.from).toBe(Date.parse("2026-11-29T00:00:00Z"));
    expect(plot.points.at(-1)!.lastYear).toBeNull();
    expect(dateLabels(plot, false, true).map((l) => l.text)).toEqual(["11월 29일", "12월 8일", "12월 17일"]);
  });

  it("lays last year over the period up to a year, and still knows it over three", () => {
    const series = daily("2024-01-01", 1082);
    const year = plotOf(series, 365)!;
    expect(year.previous.length).toBeGreaterThan(300);
    expect(year.startsAt).toBeNull();
    expect(year.points.at(-1)!.value - year.points.at(-1)!.lastYear!).toBe(365);
    const three = plotOf(series, 1095)!;
    expect(three.previous).toEqual([]);
    expect(three.points.at(-1)!.lastYear).not.toBeNull();
    expect(dateLabels(three, false, false).map((l) => l.text)).toEqual(["2024년", "2025년", "2026년"]);
  });

  it("leaves the line open where the record stops for a while", () => {
    const before = daily("2024-01-02", 470);
    const after = daily("2026-07-22", 149);
    const plot = plotOf({ ...after, points: [...before.points, ...after.points] }, 1095)!;
    const parts = runs(plot.points, false);
    expect(parts.map((r) => [r[0].date, r.at(-1)!.date])).toEqual([
      ["2024-01-02", before.end],
      ["2026-07-22", after.end],
    ]);
    // the record starts on the second of January, and 2024 is still named
    expect(dateLabels(plot, false, true).map((l) => l.text)).toEqual(["24년", "25년", "26년"]);
    // a holiday of ten days is not a gap, and neither is the step from month to month
    const days = (dates: string[]) => dates.map((d) => ({ at: Date.parse(`${d}T00:00:00Z`) }));
    expect(runs(days(["2026-02-13", "2026-02-24"]), false)).toHaveLength(1);
    expect(runs(days(["2026-01-01", "2026-02-01", "2026-03-01"]), true)).toHaveLength(1);
    expect(runs(days(["2026-01-01", "2026-03-01"]), true)).toHaveLength(2);
  });

  it("names the year of a day once the chart covers more than one", () => {
    const series = daily("2024-01-01", 1082);
    expect(pointName(plotOf(series, 1095)!, false, "2024-08-14")).toBe("2024년 8월 14일(수)");
    expect(pointName(plotOf(series, 90)!, false, "2026-12-16")).toBe("12월 16일(수)");
    expect(pointName(plotOf(series, 1095)!, true, "2024-08-01")).toBe("2024년 8월");
  });

  it("labels the first and last month when a long period holds one new year", () => {
    expect(dateLabels(plotOf(daily("2025-08-01", 504), 1095)!, false, true).map((l) => l.text)).toEqual(["25년 8월", "26년 12월"]);
  });

  it("has nothing to draw from a single point", () => {
    expect(plotOf(daily("2026-12-17", 1), 90)).toBeNull();
  });
});
