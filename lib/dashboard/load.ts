// Reads what the morning screen needs from Supabase as the signed-in user.

import type { SupabaseClient } from "@supabase/supabase-js";

import { HS_FROZEN, HS_PEELED, RECORD_START } from "@/supabase/functions/_shared/catalog.ts";
import { addDays, addMonths, kstParts, monthOf } from "@/supabase/functions/_shared/kst.ts";

import {
  type AtDailyRow,
  type AtDayRow,
  type CmpKey,
  type CustomsMonth,
  type CustomsRow,
  type DashboardInput,
  type FxMonthRow,
  type FxRow,
  type GradePriceRow,
  type KamisDailyRow,
  type SupplyReport,
  CMP,
  importMonths,
  pickDate,
} from "./model";

const PAGE = 1000; // PostgREST returns at most this many rows per request
const CHART_YEARS = 3;

type Query<T> = { range(from: number, to: number): PromiseLike<{ data: T[] | null; error: { message: string } | null }> };

/** Every row of a query, fetched a page at a time; the query must be ordered. */
async function all<T>(make: () => Query<T>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await make().range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

async function one<T>(q: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T | null> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data;
}

/** The latest date any daily source has data for, or null when nothing was collected yet. */
export async function latestDataDate(db: SupabaseClient): Promise<string | null> {
  const [china, at, kamis, fx] = await Promise.all([
    one<{ price_date: string }>(db.from("china_grade_prices").select("price_date").order("price_date", { ascending: false }).limit(1).maybeSingle()),
    one<{ trade_date: string }>(db.from("at_days").select("trade_date").gt("row_count", 0).order("trade_date", { ascending: false }).limit(1).maybeSingle()),
    one<{ survey_date: string }>(db.from("kamis_prices").select("survey_date").order("survey_date", { ascending: false }).limit(1).maybeSingle()),
    one<{ rate_date: string }>(db.from("fx_rates").select("rate_date").order("rate_date", { ascending: false }).limit(1).maybeSingle()),
  ]);
  const dates = [china?.price_date, at?.trade_date, kamis?.survey_date, fx?.rate_date].filter((d): d is string => !!d);
  return dates.length ? dates.sort().at(-1)! : null;
}

/** Date windows of the daily sources: the last weeks, and the same weeks a year before when comparing with last year. */
function windows(date: string, cmp: CmpKey): [string, string][] {
  const recent: [string, string] = [addDays(date, -45), date];
  if (cmp !== "y1") return [recent];
  // the shown value can be up to 30 days old, and its baseline is the closest day on or before a year before that
  return [[addDays(date, -CMP.y1.days - 45 - 14), addDays(date, -CMP.y1.days)], recent];
}

export type DashboardParams = { date?: string; cmp?: string; ym?: string; country?: string };

export async function loadDashboard(db: SupabaseClient, params: { date?: string; cmp: CmpKey; ym: string | null; country: string | null }, now = new Date()): Promise<DashboardInput> {
  const today = kstParts(now).date;
  const latest = (await latestDataDate(db)) ?? addDays(today, -1);
  const date = pickDate(params.date, latest);
  const base = { today, date, latest, cmp: params.cmp, ym: params.ym, country: params.country };
  const empty: DashboardInput = {
    ...base,
    fx: [],
    fxMonthly: [],
    china: [],
    chinaArticles: [],
    jinxiangHistory: [],
    atDaily: [],
    atDays: [],
    kamis: [],
    customsMonths: [],
    imports: [],
    totals: [],
    chartImports: [],
    supply: [],
  };
  if (date < RECORD_START) return empty;

  const wins = windows(date, params.cmp);
  const chartFrom = addDays(date, -366 * (CHART_YEARS + 1));
  const chartFromMonth = monthOf(chartFrom);
  const inWindows = async <T>(make: (from: string, to: string) => Query<T>) => (await Promise.all(wins.map(([f, t]) => all(() => make(f, t))))).flat();

  const [fxCny, fxUsd, fxMonthly, china, chinaArticles, jinxiangHistory, atDaily, atDays, kamis, customsMonths, chartImports, supply] = await Promise.all([
    all<FxRow>(() => db.from("fx_rates").select("rate_date,currency,krw").eq("currency", "CNY").gte("rate_date", chartFrom).lte("rate_date", date).order("rate_date")),
    inWindows<FxRow>((f, t) => db.from("fx_rates").select("rate_date,currency,krw").eq("currency", "USD").gte("rate_date", f).lte("rate_date", t).order("rate_date")),
    all<FxMonthRow>(() => db.from("fx_monthly").select("ym,currency,krw").eq("currency", "USD").gte("ym", chartFromMonth).order("ym")),
    inWindows<GradePriceRow>((f, t) =>
      db.from("china_grade_prices").select("price_date,region,grade,low,high").gte("price_date", f).lte("price_date", t).order("price_date").order("region").order("grade"),
    ),
    all<{ region: string; price_date: string }>(() =>
      db.from("china_articles").select("region,price_date").gte("price_date", addDays(date, -30)).lte("price_date", date).order("price_date").order("region"),
    ),
    all<GradePriceRow>(() =>
      db
        .from("china_grade_prices")
        .select("price_date,region,grade,low,high")
        .eq("region", "jinxiang")
        .eq("grade", "ybhj")
        .gte("price_date", chartFrom)
        .lte("price_date", date)
        .order("price_date"),
    ),
    inWindows<AtDailyRow>((f, t) =>
      db
        .from("at_daily")
        .select("trade_date,item_group,origin_group,volume_kg,value_krw,min_krw_per_kg,max_krw_per_kg")
        .gte("trade_date", f)
        .lte("trade_date", t)
        .order("trade_date")
        .order("item_group")
        .order("origin_group"),
    ),
    inWindows<AtDayRow>((f, t) => db.from("at_days").select("trade_date,markets,row_count,complete").gte("trade_date", f).lte("trade_date", t).order("trade_date")),
    inWindows<KamisDailyRow>((f, t) =>
      db
        .from("kamis_daily")
        .select("survey_date,kind,item_code,item_name,row_variety,unit,unit_size,unit_price,krw_per_kg,market_count")
        .gte("survey_date", f)
        .lte("survey_date", t)
        .order("survey_date")
        .order("kind")
        .order("item_code")
        .order("row_variety"),
    ),
    all<CustomsMonth>(() => db.from("customs_months").select("ym,confirmed").gte("ym", monthOf(RECORD_START)).order("ym")),
    all<CustomsRow>(() =>
      db
        .from("customs_imports")
        .select("ym,hs_code,country_code,country_name,weight_kg,value_usd")
        .eq("country_code", "CN")
        .in("hs_code", [HS_PEELED, HS_FROZEN])
        .gte("ym", chartFromMonth)
        .order("ym")
        .order("hs_code"),
    ),
    all<SupplyReport>(() => db.from("china_supply_reports").select("*").order("published_on", { ascending: false })),
  ]);

  // Customs rows of the shown and selected months and the same months a year before.
  const months = importMonths(date, customsMonths, params.ym);
  const wanted = [...new Set([months.shown, months.selected].filter((m): m is string => !!m).flatMap((m) => [m, addMonths(m, -12)]))];
  const [imports, totals] = wanted.length
    ? await Promise.all([
        all<CustomsRow>(() =>
          db.from("customs_imports").select("ym,hs_code,country_code,country_name,weight_kg,value_usd").in("ym", wanted).order("ym").order("country_code").order("hs_code"),
        ),
        all<{ ym: string; hs_code: string; weight_kg: number; value_usd: number }>(() =>
          db.from("customs_totals").select("ym,hs_code,weight_kg,value_usd").in("ym", wanted).order("ym").order("hs_code"),
        ),
      ])
    : [[], []];

  return {
    ...base,
    fx: [...fxCny, ...fxUsd],
    fxMonthly,
    china,
    chinaArticles,
    jinxiangHistory,
    atDaily,
    atDays,
    kamis,
    customsMonths,
    imports,
    totals,
    chartImports,
    supply,
  };
}
