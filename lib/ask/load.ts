// What the fixed questions need beyond the morning screen's own rows.

import type { SupabaseClient } from "@supabase/supabase-js";

import { all } from "@/lib/dashboard/load";
import { type AtDailyRow, type AtDayRow, type DashboardInput, importMonths } from "@/lib/dashboard/model";
import { addDays, addMonths } from "@/supabase/functions/_shared/kst.ts";

export type TotalRow = { ym: string; weight_kg: number };
export type AskExtra = {
  /** 국산 깐마늘 at the wholesale markets over the last year and the days before it that a comparison may reach. */
  atDaily: AtDailyRow[];
  atDays: AtDayRow[];
  /** All countries' imports of the last three confirmed months and the same months a year before. */
  totals: TotalRow[];
};
export const NO_EXTRA: AskExtra = { atDaily: [], atDays: [], totals: [] };

/** A year, the 30 days a shown value can lag, and the 10 a baseline can. */
const YEAR_REACH = 365 + 30 + 10;

export async function loadAskExtra(db: SupabaseClient, input: DashboardInput): Promise<AskExtra> {
  const from = addDays(input.date, -YEAR_REACH);
  const { shown } = importMonths(input.date, input.customsMonths, null);
  const months = shown ? [0, -1, -2].flatMap((n) => [addMonths(shown, n), addMonths(shown, n - 12)]) : [];
  const [atDaily, atDays, totals] = await Promise.all([
    all<AtDailyRow>(() =>
      db
        .from("at_daily")
        .select("trade_date,item_group,origin_group,volume_kg,value_krw,min_krw_per_kg,max_krw_per_kg")
        .eq("item_group", "깐마늘")
        .eq("origin_group", "국산")
        .gte("trade_date", from)
        .lte("trade_date", input.date)
        .order("trade_date"),
    ),
    all<AtDayRow>(() => db.from("at_days").select("trade_date,markets,row_count,complete").eq("complete", true).gte("trade_date", from).lte("trade_date", input.date).order("trade_date")),
    months.length ? all<TotalRow>(() => db.from("customs_totals").select("ym,hs_code,weight_kg").in("ym", months).order("ym").order("hs_code")) : [],
  ]);
  return { atDaily, atDays, totals };
}
