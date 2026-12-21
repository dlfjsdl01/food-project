import type { SupabaseClient } from "@supabase/supabase-js";
import type { KamisRow } from "./kamis.ts";
import { itemUrl, pages, parseItemPage } from "./kamis_public.ts";
import { addDays } from "./kst.ts";

// One date per reservation. Keep the primary API queue and its cursors intact.
export async function recoverKamis(db: SupabaseClient, agent: string) {
  const { data: date, error } = await db.rpc("claim_kamis_public");
  if (error) throw new Error("KAMIS reservation failed");
  if (!date) return;
  const { data: refs, error: refError } = await db.from("kamis_prices")
    .select("survey_date,kind,item_code,item_name,variety_name,grade_name,market_code,market_name,region_name,unit,unit_size,price,converted_price")
    .eq("price_origin", "api").lt("survey_date", date).gte("survey_date", addDays(date, -30))
    .order("survey_date", { ascending: false }).limit(1000);
  if (refError || !refs?.length) throw new Error("KAMIS reference unavailable");
  const rows: KamisRow[] = [];
  for (const page of pages) {
    if (page !== pages[0]) await new Promise((resolve) => setTimeout(resolve, 1200));
    const response = await fetch(itemUrl(date, page), {
      headers: { "User-Agent": agent }, redirect: "error", signal: AbortSignal.timeout(14000),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
      throw new Error("KAMIS public site unavailable");
    }
    const html = await response.text();
    if (html.length > 2_000_000) throw new Error("oversize KAMIS page");
    rows.push(...parseItemPage(html, date, page, refs as KamisRow[]));
  }
  if (!rows.length) return { date, inserted: 0 };
  const { error: writeError, data } = await db.from("kamis_prices")
    .upsert(rows.map((r) => ({ ...r, price_origin: "kamis_web" })), {
      onConflict: "survey_date,kind,item_code,variety_name,grade_name,market_code", ignoreDuplicates: true,
    }).select("survey_date");
  if (writeError) throw new Error("KAMIS insert failed");
  return { date, inserted: data.length };
}
