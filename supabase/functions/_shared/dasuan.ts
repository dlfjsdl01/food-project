// Parsing of 大蒜网 (cndasuan.com) origin price pages.
// List: https://www.cndasuan.com/news/baoxian/index.html, index_2.html, ...
// Article: one region and day per post, prices as text lines like "米料：1.00-1.25元/斤。".

import { GRADE_ALIASES, REGIONS, type GradeKey, type RegionKey } from "./catalog.ts";

export const DASUAN_ORIGIN = "https://www.cndasuan.com";
export const listPageUrl = (page: number) =>
  `${DASUAN_ORIGIN}/news/baoxian/${page <= 1 ? "index" : `index_${page}`}.html`;

export type ListItem = {
  id: number;
  url: string;
  title: string;
  priceDate: string | null;
  region: RegionKey | null;
};

export type ParsedArticle = {
  title: string;
  priceDate: string | null;
  region: RegionKey | null;
  publishedAt: string | null;
  lines: string[];
};

export type GradePrice = {
  region: RegionKey;
  grade: GradeKey;
  low: number;
  high: number;
  section: string | null;
  storage: string | null;
  rawName: string;
  rawLine: string;
};

export type PriceObservation = {
  kind: "diameter" | "type" | "other";
  section: string;
  storage: string;
  processing: string;
  approximate: boolean;
  label: string;
  low: number | null;
  high: number | null;
  unit: string | null;
  rawLine: string;
};

const TITLE_RE = /^(\d{4})年(\d{1,2})月(\d{1,2})日(.+?)大蒜最新价格$/;

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/** Price date and tracked region from a title such as 2026年12月17日金乡大蒜最新价格. */
export function readTitle(title: string): { priceDate: string | null; region: RegionKey | null } {
  const m = TITLE_RE.exec(title.trim());
  if (!m) return { priceDate: null, region: null };
  const [, y, mo, d, name] = m;
  const priceDate = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const region = REGIONS.find((r) => r.cn === name.trim())?.key ?? null;
  return { priceDate, region };
}

/** How far a title's day may be from the day it was posted; the posts we hold are all within one. */
const TITLE_SLACK_DAYS = 7;

/**
 * The price date of a title, with the year taken from the day it was posted when the title has the wrong one:
 * the site went on writing the old year for weeks after New Year (2024年1月14日 posted on 2025-01-14).
 * A title that no neighbouring year brings close to its post is left as it is.
 */
export function settleYear(priceDate: string | null, postedOn: string | null): string | null {
  if (!priceDate || !postedOn) return priceDate;
  const posted = Date.parse(`${postedOn}T00:00:00Z`);
  const [, month, day] = priceDate.split("-").map(Number);
  for (const step of [0, -1, 1]) {
    const at = new Date(Date.UTC(Number(postedOn.slice(0, 4)) + step, month - 1, day));
    // 29 February exists only in some of the years
    if (at.getUTCDate() === day && Math.abs(at.getTime() - posted) <= TITLE_SLACK_DAYS * 86_400_000) return at.toISOString().slice(0, 10);
  }
  return priceDate;
}

export function parseListPage(html: string): ListItem[] {
  const items: ListItem[] = [];
  const re = /<h2>\s*<a href="(https?:\/\/www\.cndasuan\.com\/news\/baoxian\/articles_(\d+)\.html)"[^>]*title="([^"]*)"/g;
  const found = [...html.matchAll(re)];
  found.forEach((m, i) => {
    const title = decodeEntities(m[3]).trim();
    const card = html.slice(m.index, found[i + 1]?.index);
    const postedOn = /<time datetime="(\d{4}-\d{2}-\d{2})/.exec(card)?.[1] ?? null;
    const { priceDate, region } = readTitle(title);
    items.push({ id: Number(m[2]), url: m[1].replace(/^http:/, "https:"), title, priceDate: settleYear(priceDate, postedOn), region });
  });
  return items;
}

/** The page number behind the 末页 (last page) link, when present. */
export function lastPageNumber(html: string): number | null {
  const m = /index_(\d+)\.html'?"?>末页/.exec(html);
  return m ? Number(m[1]) : null;
}

export function parseArticle(html: string): ParsedArticle {
  const title = decodeEntities(/<h1>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? "")
    .replace(/<[^>]+>/g, "")
    .trim();
  const time = /<time datetime="(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}(?::\d{2})?)"/.exec(html);
  const publishedAt = time ? `${time[1]}T${time[2].length === 5 ? `${time[2]}:00` : time[2]}+08:00` : null;
  const body = /<article class="garlic-content">([\s\S]*?)<\/article>/.exec(html)?.[1] ?? "";
  const text = body
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d|\/table)[^>]*>/gi, "\n")
    .replace(/<td[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "");
  const lines = decodeEntities(text)
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const { priceDate, region } = readTitle(title);
  return { title, priceDate: settleYear(priceDate, time?.[1] ?? null), region, publishedAt, lines };
}

type PriceLine = {
  section: string | null;
  storage: string | null;
  rawName: string;
  low: number;
  high: number;
  raw: string;
};

const PRICE_RE = /^(.+?)[：:]\s*(\d+(?:\.\d+)?)(?:\s*[-—–~～]\s*(\d+(?:\.\d+)?))?\s*元\/斤/;
const HEADING_RE = /^(.+?)[：:]\s*$/;
const STORAGE = new Set(["库内", "库外"]);

/** Price lines with the market section and storage block they sit under. */
function priceLines(lines: string[]): PriceLine[] {
  const out: PriceLine[] = [];
  let section: string | null = null;
  let storage: string | null = null;
  for (const line of lines) {
    // The official quote table and the notes below it repeat or mix markets.
    if (line.includes("交易价格") || line.startsWith("备注")) break;
    const price = PRICE_RE.exec(line);
    if (price) {
      const low = Number(price[2]);
      out.push({
        section,
        storage,
        rawName: price[1].replace(/\s+/g, ""),
        low,
        high: price[3] ? Number(price[3]) : low,
        raw: line,
      });
      continue;
    }
    const heading = HEADING_RE.exec(line);
    if (!heading) continue;
    const name = heading[1].replace(/\s+/g, "");
    if (STORAGE.has(name)) {
      storage = name;
    } else {
      section = name;
      storage = null;
    }
  }
  return out;
}

function pick(region: RegionKey, lines: PriceLine[]): GradePrice[] {
  const seen = new Set<GradeKey>();
  const out: GradePrice[] = [];
  for (const line of lines) {
    const grade = GRADE_ALIASES[line.rawName];
    if (!grade || seen.has(grade)) continue;
    seen.add(grade);
    out.push({
      region,
      grade,
      low: line.low,
      high: line.high,
      section: line.section,
      storage: line.storage,
      rawName: line.rawName,
      rawLine: line.raw,
    });
  }
  return out;
}

/**
 * Grade prices an article gives its own region, plus prices for regions whose
 * market appears as a section of this article (the 金乡 post lists 鱼山 and 马集).
 */
export function gradePricesForArticle(article: ParsedArticle): { own: GradePrice[]; derived: GradePrice[] } {
  const region = REGIONS.find((r) => r.key === article.region);
  if (!region) return { own: [], derived: [] };
  const lines = priceLines(article.lines);
  const sections = [...new Set(lines.map((l) => l.section))];
  const chosen = sections.includes(region.cn) ? region.cn : sections[0];
  const own = pick(region.key, lines.filter((l) => l.section === chosen));

  const derived: GradePrice[] = [];
  for (const sub of REGIONS) {
    if (sub.alsoIn?.region !== region.key) continue;
    const section = sections.find((s) => s?.startsWith(sub.alsoIn!.sectionPrefix));
    if (section === undefined) continue;
    derived.push(...pick(sub.key, lines.filter((l) => l.section === section)));
  }
  return { own, derived };
}

/** Non-grade lines are retained separately and never become one of five grades. */
export function observationsForArticle(article: ParsedArticle): PriceObservation[] {
  const seen = new Map<string, PriceObservation | null>();
  let section = "", storage = "", processing = "";
  for (const value of article.lines) {
    const line = value.trim();
    if (line.includes("交易价格") || line.startsWith("备注")) break;
    const heading = HEADING_RE.exec(line)?.[1]?.trim();
    if (heading) {
      if (/^库[内外]蒜?$/.test(heading)) {
        storage = heading;
        processing = "";
      } else if (/^(精加工|加工货)$/.test(heading)) {
        processing = heading;
      } else {
        section = heading;
        storage = processing = "";
      }
      continue;
    }
    const match = /^([^:：]{1,32})[：:]\s*(\d+(?:\.\d+)?)(?:\s*[-—–~～－至]\s*(\d+(?:\.\d+)?))?\s*(元[/／](?:斤|公斤|kg))(左右)?[。；;]?$/.exec(line);
    if (!match) continue;
    const label = match[1].replace(/\s+/g, "");
    if (GRADE_ALIASES[label] || /蒜苗|蒜薹|蒜苔|种子|蒜种|蒜黄|蒜青/.test(label)) continue;
    const low = Number(match[2]), high = Number(match[3] ?? match[2]);
    if (!(low > 0 && high >= low && Number.isFinite(high))) continue;
    const kind = /直径|规格|尺寸|厘米|\dcm/i.test(label) ? "diameter" : /蒜|混级|红皮|白皮|市场货|印尼货|统货|小三级|品种/.test(label) ? "type" : "other";
    if (kind === "other") continue;
    const unit = match[4].replace("／", "/");
    const key = JSON.stringify([section, storage, processing, label, unit]);
    const prev = seen.get(key);
    if (prev === null || (prev && (prev.low !== low || prev.high !== high || prev.approximate !== !!match[5]))) {
      seen.set(key, null); // conflicting quotes in one block have no single reliable price
      continue;
    }
    seen.set(key, { kind, label, low, high, unit, section, storage, processing, approximate: !!match[5], rawLine: line });
  }
  return [...seen.values()].filter((value): value is PriceObservation => value !== null);
}
