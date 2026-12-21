import type { SupabaseClient } from "@supabase/supabase-js";

const pageSize = 50;
const maxPages = 6;

// The portal groups settlements differently from katSale/trades. Preserve its
// original text fields in a separate table. Never synthesize amounts or codes.
export function marketUrl(date: string, page = 1) {
  const params = new URLSearchParams({ startDate: date, endDate: date, largeCd: "12", midCd: "09",
    pageNo: String(page), pageUnit: String(pageSize) });
  return "https://at.agromarket.kr/domeinfo/marketTradeStatus.do?" + params;
}

export function parseMarketPage(html: string, date: string, page: number) {
  for (const [id, expected] of Object.entries({ startDate: date, endDate: date, largeCdBefore: "12", midCdBefore: "09" })) {
    const tag = html.match(new RegExp('<input\\b[^>]*\\sid="' + id + '"[^>]*>'))?.[0];
    if (tag?.match(/\svalue="([^"]*)"/)?.[1] !== expected) throw new Error("aT selection mismatch");
  }
  const totalText = html.match(/총\s*<strong class="blue_txt">\s*([\d,]+)\s*<\/strong>\s*건/)?.[1];
  const table = html.match(/<caption>noticeTable<\/caption>([\s\S]*?)<\/table>/)?.[1];
  if (!totalText || !table) throw new Error("aT table missing");
  const total = Number(totalText.replace(/,/g, ""));
  if (!Number.isSafeInteger(total) || total > maxPages * pageSize) throw new Error("aT public page budget");
  const rows: string[][] = [];
  for (const tr of table.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = Array.from(tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g), (m) => m[1].trim());
    if (!row.length || (total === 0 && row.length === 1)) continue;
    if (row.length !== 13 || row[0] !== date || row[2] !== "마늘" || !row[3] || !row[7] ||
        row.some((value) => value.includes("<") || value.length > 128)) throw new Error("aT invalid observation");
    rows.push(row);
  }
  if (rows.length !== Math.min(pageSize, total - (page - 1) * pageSize)) throw new Error("aT short page");
  return { total, rows };
}

export async function readMarketDay(date: string, get: (url: string) => Promise<string>) {
  let total: number | undefined;
  const all: string[][] = [];
  for (let page = 1; total === undefined || all.length < total; page++) {
    const parsed = parseMarketPage(await get(marketUrl(date, page)), date, page);
    if (total !== undefined && parsed.total !== total) throw new Error("aT result changed");
    total = parsed.total;
    all.push(...parsed.rows);
  }
  if (new Set(all.map((row) => JSON.stringify(row))).size !== total) throw new Error("aT overlapping pages");
  const observations = all.filter((row) => !/마늘[쫑종]/.test(row[3]));
  return { trade_date: date, published: total, observations, markets: new Set(observations.map((r) => r[7])).size };
}

export async function recoverAt(db: SupabaseClient, agent: string) {
  const { data: date, error } = await db.rpc("claim_at_public");
  if (error) throw new Error("aT reservation failed");
  if (!date) return;
  const deadline = Date.now() + 80_000;
  const day = await readMarketDay(date, async (url) => {
    await new Promise((resolve) => setTimeout(resolve, 1400));
    const timeout = Math.min(18000, deadline - Date.now());
    if (timeout < 1000) throw new Error("aT deadline");
    const res = await fetch(url, { headers: { "User-Agent": agent }, redirect: "error", signal: AbortSignal.timeout(timeout) });
    if (!res.ok || !res.headers.get("content-type")?.includes("text/html")) throw new Error("aT unavailable");
    const text = await res.text();
    if (text.length > 1_200_000) throw new Error("oversized aT table");
    return text;
  });
  if (day.observations.length) {
    const { error } = await db.from("at_public_days").upsert(day, { onConflict: "trade_date", ignoreDuplicates: true });
    if (error) throw new Error("aT write failed");
  }
  return { date, observations: day.observations.length };
}
