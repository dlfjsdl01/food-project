// Reads the insight's figures from Supabase.

import type { SupabaseClient } from "@supabase/supabase-js";

import { HS_PEELED } from "./catalog.ts";
import type { InsightRows } from "./insight.ts";
import { addDays, addMonths, monthOf } from "./kst.ts";

async function rows<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

/** The latest date any daily source has data for, or null when nothing was collected yet. */
export async function latestDataDate(db: SupabaseClient): Promise<string | null> {
  const [china, at, kamis, fx] = await Promise.all([
    rows<{ d: string }>(db.from("china_grade_prices").select("d:price_date").order("price_date", { ascending: false }).limit(1)),
    rows<{ d: string }>(db.from("at_days").select("d:trade_date").gt("row_count", 0).order("trade_date", { ascending: false }).limit(1)),
    rows<{ d: string }>(db.from("kamis_prices").select("d:survey_date").order("survey_date", { ascending: false }).limit(1)),
    rows<{ d: string }>(db.from("fx_rates").select("d:rate_date").order("rate_date", { ascending: false }).limit(1)),
  ]);
  return [...china, ...at, ...kamis, ...fx].map((r) => r.d).sort().at(-1) ?? null;
}

/** A value older than this is not the morning's news, so it is not a fact (the screen shows 30 days). */
const FRESH_DAYS = 7;
const BASELINE_DAYS = 14;

/** What was known on a reference day. */
export async function loadInsightRows(db: SupabaseClient, date: string): Promise<InsightRows> {
  const from = addDays(date, -(FRESH_DAYS + BASELINE_DAYS));
  const expectedMonth = addMonths(monthOf(date), Number(date.slice(8, 10)) >= 15 ? -1 : -2);
  const [china, fx, at, days, retail, months, supply] = await Promise.all([
    rows<{ price_date: string; low: number; high: number }>(
      db.from("china_grade_prices").select("price_date,low,high").eq("region", "jinxiang").eq("grade", "ybhj").gte("price_date", from).lte("price_date", date).order("price_date"),
    ),
    rows<{ rate_date: string; krw: number }>(db.from("fx_rates").select("rate_date,krw").eq("currency", "CNY").gte("rate_date", from).lte("rate_date", date).order("rate_date")),
    rows<{ trade_date: string; volume_kg: number; value_krw: number }>(
      db.from("at_daily").select("trade_date,volume_kg,value_krw").eq("item_group", "깐마늘").eq("origin_group", "국산").gte("trade_date", from).lte("trade_date", date).order("trade_date"),
    ),
    rows<{ trade_date: string }>(db.from("at_days").select("trade_date").eq("complete", true).gte("trade_date", from).lte("trade_date", date)),
    rows<{ survey_date: string; krw_per_kg: number | null }>(
      db.from("kamis_daily").select("survey_date,krw_per_kg").eq("item_code", "258").eq("kind", "retail").not("krw_per_kg", "is", null).gte("survey_date", from).lte("survey_date", date).order("survey_date"),
    ),
    rows<{ ym: string }>(db.from("customs_months").select("ym").eq("confirmed", true).lte("ym", expectedMonth).order("ym", { ascending: false }).limit(1)),
    rows<NonNullable<InsightRows["supply"]>>(
      db.from("china_supply_reports").select("meeting,forecast_year,production,opening_stock,closing_stock").lte("published_on", date).order("published_on", { ascending: false }).limit(1),
    ),
  ]);

  let imports: InsightRows["imports"] = null;
  const ym = months[0]?.ym;
  if (ym) {
    const lastYear = addMonths(ym, -12);
    const [peeled, totals] = await Promise.all([
      rows<{ ym: string; weight_kg: number; value_usd: number }>(db.from("customs_imports").select("ym,weight_kg,value_usd").eq("country_code", "CN").eq("hs_code", HS_PEELED).in("ym", [ym, lastYear])),
      rows<{ ym: string; weight_kg: number }>(db.from("customs_totals").select("ym,weight_kg").in("ym", [ym, lastYear])),
    ]);
    const trade = (m: string) => {
      const r = peeled.find((x) => x.ym === m);
      return { kg: Number(r?.weight_kg ?? 0), usd: Number(r?.value_usd ?? 0) };
    };
    const total = (m: string) => totals.filter((t) => t.ym === m).reduce((s, t) => s + Number(t.weight_kg), 0);
    imports = { ym, peeled: trade(ym), peeledLastYear: trade(lastYear), totalKg: total(ym), totalKgLastYear: total(lastYear) };
  }

  const fresh = addDays(date, -FRESH_DAYS);
  const recent = <T extends { date: string }>(series: T[]) => ((series.at(-1)?.date ?? "") >= fresh ? series : []);
  const complete = new Set(days.map((d) => d.trade_date));
  const s = supply[0];
  const n = (v: number | null) => (v == null ? null : Number(v));
  return {
    date,
    china: recent(china.map((r) => ({ date: r.price_date, low: Number(r.low), high: Number(r.high) }))),
    fx: recent(fx.map((r) => ({ date: r.rate_date, krw: Number(r.krw) }))),
    wholesale: recent(at.filter((r) => complete.has(r.trade_date)).map((r) => ({ date: r.trade_date, kg: Number(r.volume_kg), krw: Number(r.value_krw) }))),
    retail: recent(retail.map((r) => ({ date: r.survey_date, krw: Number(r.krw_per_kg) }))),
    imports,
    supply: s ? { meeting: s.meeting, forecast_year: n(s.forecast_year), production: n(s.production), opening_stock: n(s.opening_stock), closing_stock: n(s.closing_stock) } : null,
  };
}
