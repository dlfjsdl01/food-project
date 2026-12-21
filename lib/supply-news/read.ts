import type { SupabaseClient } from "@supabase/supabase-js";
import { withReportSummaries } from "./reports";
import { overseasBrief, type Quote } from "./overseas";
import { isBriefingCategory, weekStart } from "./model";
import { cloudflare } from "@/lib/ask/ai";
import { digest, factsFor, FREE_MODEL, prompt, validatePicks } from "@/lib/summary/model";
import { type FeedState, groupStories, periodGroups, type Story, todayKst } from "./model";

export const columns = "id,title,canonical_url,source,country,category,published_at,status,stage,feed,event_name,translated_excerpt,translated_title,summary_lines,numeric_facts,market_impact,summary_status";
export async function loadBrief(db: SupabaseClient, date: string, admin: boolean) {
  const [stories, states, cache, prices] = await Promise.all([
    db.from("supply_news").select(columns).eq("status", "published").lte("published_at", date)
      .order("published_at", { ascending: false }).order("id").limit(500),
    db.from("news_feeds").select("id,state,last_success,tried_at,matched,reason,attempts"),
    db.from("news_briefs").select("window_days,signature,picked").eq("day", date),
    db.from("china_grade_prices").select("region,price_date,low,high,storage,china_articles(url)")
      .eq("grade", "ybhj").gte("price_date", weekStart(date)).lte("price_date", date)
      .order("price_date", { ascending: false }).order("region").limit(60),
  ]);
  if (stories.error) return null;
  const rows = await withReportSummaries(db, (stories.data ?? []) as Story[], weekStart(date));
  const day = periodGroups(rows, date, 1);
  const week = periodGroups(rows, date, 7);
  const groups = groupStories(rows);
  const make = async (days: 1 | 7) => {
    const selected = days === 1 ? day : week;
    const facts = factsFor(selected);
    const signature = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(facts)))))
      .map((v) => v.toString(16).padStart(2, "0")).join("");
    const saved = cache.data?.find((v) => v.window_days === days);
    const previous = saved?.signature === signature ? validatePicks(saved.picked, facts.length) : null;
    const rule = digest(selected, previous);
    const now = new Date();
    const kst = new Date(now.getTime() + 9 * 3600000);
    // Only the first administrator visit after 07:30 may reserve a call.
    // The unique date/window pair also bounds concurrent requests and failed attempts.
    if (
      !admin || saved || cache.error || facts.length < 2 || date !== todayKst() ||
      kst.getUTCHours() * 60 + kst.getUTCMinutes() < 450 || process.env.GARLIC_NEWS_AI === "0"
    ) return rule;
    const ask = cloudflare(FREE_MODEL);
    if (!ask) return rule;
    try {
      const gate = await db.rpc("ask_limit");
      if (gate.error || gate.data) return rule;
      const lock = await db.from("news_briefs").insert({ window_days: days, signature });
      if (lock.error) return rule;
      const answer = await ask([{ role: "user", content: prompt(facts, days) }], { maxTokens: 48, signal: AbortSignal.timeout(4500) });
      const picked = validatePicks(JSON.parse(answer), facts.length);
      if (!picked) return rule;
      const res = await db.from("news_briefs").update({ picked }).eq("day", date).eq("window_days", days).eq("signature", signature);
      if (!res.error) return digest(selected, picked);
    } catch { /* keep the deterministic summary, do not retry on refresh */ }
    return rule;
  };
  const [daily, weekly] = await Promise.all([make(1), make(7)]);
  return {
    groups,
    overseas: overseasBrief(
      groupStories(rows.filter((r) => isBriefingCategory(r.category))), date, (prices.data ?? []) as unknown as Quote[],
      prices.error ? "error" : (prices.data ?? []).length ? "ok" : "empty",
    ),
    daily,
    weekly,
    states: (states.data ?? []) as FeedState[],
    date,
    limited: rows.length === 500,
    statusError: !!states.error,
  };
}
export type MorningNews = Awaited<ReturnType<typeof loadBrief>>;
