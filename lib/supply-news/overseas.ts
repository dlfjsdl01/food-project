import { REGIONS } from "@/supabase/functions/_shared/catalog.ts";
import { type Group, weekStart } from "./model";

export type Quote = {
  region: string; price_date: string; low: number; high: number; storage: string | null;
  china_articles: { url: string } | null;
};

export function overseasBrief(groups: Group[], date: string, prices: Quote[]) {
  const week = weekStart(date);
  const overseas = groups.filter(({ lead }) =>
    lead.country !== "한국" && lead.status === "published" && lead.published_at <= date
  );
  const current = overseas.filter(({ lead }) => lead.published_at >= week);
  const sources = new Map<string, Group>();
  for (const g of current) {
    if (!sources.has(g.lead.country) || g.lead.stage === "정정" || g.lead.stage === "취소") sources.set(g.lead.country, g);
  }
  const quotes = prices.flatMap(p => {
    const market = REGIONS.find(r => r.key === p.region);
    const url = p.china_articles?.url;
    if (!market || !url || !/^https:\/\/(?:www\.)?cndasuan\.com\//i.test(url) ||
      p.price_date < week || p.price_date > date || !(p.low > 0 && p.high >= p.low)) return [];
    return [{ market: market.ko, date: p.price_date, url, price: p.low.toFixed(2) + "–" + p.high.toFixed(2),
      type: p.storage === "库内" ? "저장" : p.storage === "库外" ? "비저장" : "" }];
  });
  const latest = quotes.map(q => q.date).sort().at(-1);
  return {
    today: current.filter(g => g.lead.published_at === date).length,
    count: current.length,
    countries: sources.size,
    stories: [...sources.values()].slice(0, 4),
    quotes: quotes.filter(q => q.date === latest).slice(0, 3),
  };
}
