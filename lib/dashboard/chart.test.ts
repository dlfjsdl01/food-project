import { describe, expect, it } from "vitest";

import { addDays } from "@/supabase/functions/_shared/kst.ts";

import { axisTicks, dateLabels, plotOf } from "./chart";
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
    expect(dateLabels(three, false, true).at(-1)!.text).toBe("26년 12월");
  });

  it("has nothing to draw from a single point", () => {
    expect(plotOf(daily("2026-12-17", 1), 90)).toBeNull();
  });
});
