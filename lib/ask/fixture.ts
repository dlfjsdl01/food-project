// Made-up figures for tests and the eval, in the shape of the stored tables,
// and a stand-in for the Supabase client that the real loaders read them
// through. No value here is a real quote.
//
// The holes are like the real ones: 진샹 has no quotes from May 2025 to June
// 2026, the wholesale markets stopped answering after 15 December, and one day
// in August was only partly collected, at a price no full day ever had.

import type { SupabaseClient } from "@supabase/supabase-js";

import { addDays, addMonths, dateRange, isWeekday, monthOf, monthRange } from "@/supabase/functions/_shared/kst.ts";

type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

export const FIXTURE_NOW = new Date("2026-12-18T00:30:00Z"); // 12월 18일(금) 09:30 in Korea
export const FIXTURE_LATEST = "2026-12-17";
export const PARTIAL_DAY = "2026-08-12";
const AT_LAST = "2026-12-15";
const GAP: [string, string] = ["2025-05-01", "2026-06-30"];

const wave = (i: number, period: number, size: number, shift = 0) => Math.sin(((i + shift) / period) * 2 * Math.PI) * size;
const to = (n: number, digits = 0) => Number(n.toFixed(digits));

export function fixtureTables(): Tables {
  const days = dateRange("2024-01-01", FIXTURE_LATEST);
  const t: Tables = {
    china_grade_prices: [],
    china_articles: [],
    at_daily: [],
    at_days: [],
    at_trades: [],
    kamis_daily: [],
    kamis_prices: [],
    fx_rates: [],
    fx_monthly: [],
    customs_months: [],
    customs_imports: [],
    customs_totals: [],
    china_supply_reports: [],
    china_supply_notices: [],
    insights: [],
  };

  const GRADE_STEP = { mill: -0.6, ybhj: 0, hhj: 0.35, zdhj: 0.7, ls: -0.3 };
  const REGION_STEP = { jinxiang: 0, cangshan: 0.25, laiwu: 0.15, qixian: -0.2, zhongmou: -0.15 };
  days.forEach((d, i) => {
    for (const [region, dr] of Object.entries(REGION_STEP)) {
      if (region === "jinxiang" && d >= GAP[0] && d <= GAP[1]) continue;
      if (region === "laiwu" && d === FIXTURE_LATEST) continue;
      t.china_articles.push({ region, price_date: d });
      for (const [grade, dg] of Object.entries(GRADE_STEP)) {
        const mid = 5.2 + dr + dg + wave(i, 400, 0.9) + wave(i, 23, 0.12);
        t.china_grade_prices.push({ price_date: d, region, grade, low: to(mid - 0.05, 2), high: to(mid + 0.05, 2) });
      }
    }
    if (isWeekday(d)) {
      t.fx_rates.push({ rate_date: d, currency: "CNY", krw: to(171 + wave(i, 300, 6) + wave(i, 17, 0.6), 2) });
      t.fx_rates.push({ rate_date: d, currency: "USD", krw: to(1203 + wave(i, 350, 40), 2) });
    }
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (dow !== 0 && d <= addDays(AT_LAST, 1)) {
      const complete = d <= AT_LAST && d !== PARTIAL_DAY;
      const items: [string, string, number, number][] = [
        ["깐마늘", "국산", 5400 + wave(i, 365, 700) + wave(i, 11, 90), 61000 + wave(i, 7, 9000)],
        ["깐마늘", "수입", 3900 + wave(i, 200, 200), 1400],
        ["냉동 마늘", "수입", 2350 + wave(i, 220, 160), 2100],
        ["통마늘 (난지형)", "국산", 3300 + wave(i, 365, 300), 5200 + wave(i, 9, 900)],
        ["통마늘 (한지형)", "국산", 6100 + wave(i, 365, 350), 640],
      ];
      t.at_days.push({ trade_date: d, markets: complete ? 32 : 9, row_count: complete ? 120 : 14, complete });
      for (const [item_group, origin_group, price, kg] of items) {
        const volume = complete ? Math.round(kg) : 300;
        const value = Math.round((complete ? price : 19999) * volume);
        t.at_daily.push({ trade_date: d, item_group, origin_group, volume_kg: volume, value_krw: value, min_krw_per_kg: to(price * 0.6), max_krw_per_kg: to(price * 1.5) });
      }
      if (complete) t.at_trades.push({ trade_date: d, row_no: 1, market_code: "110001", item_group: "냉동 마늘", origin_group: "수입", unit_name: "kg", total_qty: 1800, total_price: Math.round((2400 + wave(i, 220, 160)) * 1800) });
    }
    if (isWeekday(d)) {
      const surveys: [string, string, string, string, number][] = [
        ["258", "깐마늘(국산)", "", "wholesale", 5900 + wave(i, 365, 650)],
        ["258", "깐마늘(국산)", "", "retail", 8800 + wave(i, 365, 600)],
        ["244", "피마늘", "난지(대서)", "wholesale", 3600 + wave(i, 365, 320)],
      ];
      for (const [item_code, item_name, row_variety, kind, price] of surveys) {
        t.kamis_daily.push({ survey_date: d, kind, item_code, item_name, row_variety, unit: "kg", unit_size: 1, unit_price: to(price), krw_per_kg: to(price, 1), market_count: 8 });
      }
      t.kamis_prices.push({ survey_date: d });
    }
  });

  for (const ym of monthRange("2024-01", monthOf(FIXTURE_LATEST))) {
    const n = monthRange("2024-01", ym).length;
    t.fx_monthly.push({ ym, currency: "USD", krw: to(1203 + wave(n, 11, 40), 2) }, { ym, currency: "CNY", krw: to(171 + wave(n, 10, 6), 2) });
    // December is still being counted: a few kilograms, not confirmed
    const confirmed = ym <= "2026-11";
    t.customs_months.push({ ym, confirmed });
    const rows: [string, string, string, number, number][] = [
      ["CN", "중국", "0710802000", 2_600_000 + wave(n, 12, 700_000), 1.62 + wave(n, 9, 0.2)],
      ["CN", "중국", "0703201000", 900_000 + wave(n, 12, 400_000, 3), 2.31 + wave(n, 8, 0.2)],
      ["VN", "베트남", "0712901000", 14_000 + wave(n, 5, 6_000), 3.4],
      ["VN", "베트남", "0710802000", ym.endsWith("-10") ? 0 : 5_200, 2.1],
      ["US", "미국", "0712901000", 21_000 + wave(n, 6, 5_000), 5.2],
    ];
    for (const [country_code, country_name, hs_code, kg, usd] of rows) {
      const weight_kg = Math.round(confirmed ? kg : kg / 50);
      if (weight_kg) t.customs_imports.push({ ym, hs_code, country_code, country_name, weight_kg, value_usd: Math.round(weight_kg * usd) });
    }
    for (const hs_code of [...new Set(rows.map((r) => r[2]))]) {
      const own = t.customs_imports.filter((r) => r.ym === ym && r.hs_code === hs_code);
      t.customs_totals.push({ ym, hs_code, weight_kg: own.reduce((s, r) => s + Number(r.weight_kg), 0), value_usd: own.reduce((s, r) => s + Number(r.value_usd), 0) });
    }
  }

  [
    ["2025-09", "2025-09-12", 2025, 1100, 1410, 205, 270, 290],
    ["2026-03", "2026-03-27", 2026, 1160, 1470, 211, 290, 301],
    ["2026-09", "2026-09-21", 2026, 1150, 1492, 218, 290, 312],
  ].forEach(([meeting, published_on, forecast_year, planted_area, production, exports, opening_stock, closing_stock], i) =>
    t.china_supply_reports.push({
      id: i + 1,
      meeting,
      published_on,
      source_url: null,
      planted_area,
      yield_per_mu: 1.29,
      production,
      exports,
      opening_stock,
      closing_stock,
      processing: 400 + i * 6,
      wholesale_price: 8,
      wholesale_price_high: 9,
      price_month: addMonths(String(meeting), -1),
      source: "auto",
      forecast_year,
    }),
  );
  return t;
}

/** Answers the few kinds of query the loaders make from tables in memory. */
export function fakeDb(tables: Tables): SupabaseClient {
  const from = (name: string) => {
    if (!tables[name]) throw new Error(`no table ${name}`);
    const keep: ((r: Row) => boolean)[] = [];
    const orders: { col: string; asc: boolean }[] = [];
    let cut: [number, number] = [0, 999]; // PostgREST's page
    const lt = (a: unknown, b: unknown) => (a as number) < (b as number);
    const done = () => {
      const rows = tables[name]
        .filter((r) => keep.every((k) => k(r)))
        .sort((a, b) => {
          for (const { col, asc } of orders) if (a[col] !== b[col]) return lt(a[col], b[col]) === asc ? -1 : 1;
          return 0;
        })
        .slice(cut[0], cut[1] + 1)
        // latestDataDate() reads each date column as "d"
        .map((r) => ({ ...r, d: r.price_date ?? r.trade_date ?? r.survey_date ?? r.rate_date }));
      return { data: rows, error: null };
    };
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => (keep.push((r) => r[c] === v), q),
      in: (c: string, v: unknown[]) => (keep.push((r) => v.includes(r[c])), q),
      gt: (c: string, v: unknown) => (keep.push((r) => lt(v, r[c])), q),
      lt: (c: string, v: unknown) => (keep.push((r) => lt(r[c], v)), q),
      gte: (c: string, v: unknown) => (keep.push((r) => !lt(r[c], v)), q),
      lte: (c: string, v: unknown) => (keep.push((r) => !lt(v, r[c])), q),
      order: (col: string, o?: { ascending?: boolean }) => (orders.push({ col, asc: o?.ascending !== false }), q),
      limit: (n: number) => ((cut = [0, n - 1]), q),
      range: (a: number, b: number) => ((cut = [a, b]), q),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve().then(done).then(ok, no),
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}
