// China's garlic balance sheet (中国大蒜年度供需平衡表) as the ministry posts it:
// the list of posts, the sheet inside a post (an HTML table or a picture), and
// the sums that tell a misread figure. The dashboard uses the last column, the
// meeting's newest forecast.

import { addMonths } from "./kst.ts";

const BASE = "https://scs.moa.gov.cn/jcyj/";
export const listUrl = (page: number) => `${BASE}${page === 0 ? "index" : `index_${page}`}.htm`;

export type SupplyNotice = { meeting: string; publishedOn: string; url: string };

const FIGURES = {
  total_supply: "总供给",
  opening_stock: "期初库存",
  planted_area: "面积",
  production: "产量",
  yield_per_mu: "单产",
  imports: "进口量",
  total_demand: "总需求",
  domestic_consumption: "国内消费量",
  fresh: "鲜食消费量",
  processing: "加工消费量",
  seed: "种用消费量",
  loss: "损耗量",
  exports: "出口量",
  closing_stock: "期末库存",
} as const;
type Figure = keyof typeof FIGURES;
const FIGURE_KEYS = Object.keys(FIGURES) as Figure[];

/** The last column; wholesale_price is the printed range in 元/吨, e.g. "9000-10000". */
export type Sheet = Record<Figure, number | null> & { label: string; wholesale_price: string | null };

// ───────────── list ─────────────

const TITLE_RE = /^中国大蒜(?:年度)?供需平衡表(详细版|大众版)?（(\d{4})年(\d{1,2})月会商发布）$/;

/** One post per meeting: the detailed edition; the popular edition (大众版) is never read. */
export function parseSupplyList(html: string): SupplyNotice[] {
  const found = new Map<string, SupplyNotice>();
  for (const [item] of html.matchAll(/<li[^>]*>(?:(?!<\/li>)[\s\S])*<\/li>/g)) {
    const href = /href="([^"]+)"/.exec(item)?.[1];
    const title = TITLE_RE.exec(/title=['"]([^'"]+)['"]/.exec(item)?.[1].trim() ?? "");
    const day = /(\d{4}-\d{2}-\d{2})<\/span>/.exec(item)?.[1];
    if (!href || !title || !day || title[1] === "大众版") continue;
    const url = new URL(href, BASE).href;
    const meeting = `${title[2]}-${title[3].padStart(2, "0")}`;
    if (url.startsWith(BASE) && !found.has(meeting)) found.set(meeting, { meeting, publishedOn: day, url });
  }
  return [...found.values()];
}

// ───────────── post ─────────────

const cellText = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|\s/g, "")
    .replace(/[↑↓]/g, "");

/** The sheet when the post has it as a table, else the pictures that may hold it. */
export function readSheetPost(html: string, url: string): { table: Sheet | null; images: string[] } {
  for (const [table] of html.matchAll(/<table[\s\S]*?<\/table>/g)) {
    const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/g)].map(([tr]) => [...tr.matchAll(/<t[dh][\s>][\s\S]*?<\/t[dh]>/g)].map(([c]) => cellText(c)));
    const last = (name: string) => rows.find((r) => r[0]?.replace(/^其中：/, "") === name)?.at(-1) ?? null;
    if (last(FIGURES.total_supply) === null) continue;
    const number = (s: string | null) => (s && /^\d+(\.\d+)?$/.test(s) ? Number(s) : null);
    const figures = Object.fromEntries(FIGURE_KEYS.map((k) => [k, number(last(FIGURES[k]))])) as Record<Figure, number | null>;
    return { table: { label: last("指标") ?? "", ...figures, wholesale_price: last("国内市场批发均价") }, images: [] };
  }
  // The ministry's own uploads are named W0…; anything else on the page is decoration.
  const images = [...html.matchAll(/<img[^>]*\ssrc="(data:image\/(?:png|jpeg);base64,[^"]+|[^"]*\bW0\d+\.(?:png|jpe?g))"/gi)].map((m) => (m[1].startsWith("data:") ? m[1] : new URL(m[1], url).href));
  return { table: null, images };
}

// ───────────── reading a picture ─────────────

export const SHEET_PROMPT = `This is the "中国大蒜年度供需平衡表" (China garlic annual supply-demand balance sheet) published by China's Ministry of Agriculture.
Read every data column from left to right. For each column return its header label exactly as printed (e.g. "2026年（9月预测）") and these rows as numbers:
${FIGURE_KEYS.map((k) => `${FIGURES[k]}=${k}`).join(", ")}.
Also return 国内市场批发均价 as wholesale_price, written "low-high" with ASCII digits and a single hyphen (e.g. "9000-10000").
Ignore ↑ ↓ arrows and stray marks. Copy numbers exactly as printed; do not compute or correct them. If a cell cannot be read, use null.`;

const CELL = { type: "NUMBER", nullable: true };
export const SHEET_SCHEMA = {
  type: "OBJECT",
  properties: {
    columns: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { label: { type: "STRING" }, ...Object.fromEntries(FIGURE_KEYS.map((k) => [k, CELL])), wholesale_price: { type: "STRING", nullable: true } },
        required: ["label", ...FIGURE_KEYS, "wholesale_price"],
      },
    },
  },
  required: ["columns"],
};

/** The last column of a model's answer, or null when it is not a sheet. */
export function sheetFromAnswer(answer: unknown): Sheet | null {
  const last = (answer as { columns?: Record<string, unknown>[] } | null)?.columns?.at?.(-1);
  if (!last || typeof last.label !== "string") return null;
  const figures = Object.fromEntries(FIGURE_KEYS.map((k) => [k, typeof last[k] === "number" ? last[k] : null])) as Record<Figure, number | null>;
  return { label: last.label.replace(/\s/g, ""), ...figures, wholesale_price: typeof last.wholesale_price === "string" ? last.wholesale_price : null };
}

// ───────────── checks ─────────────

const LABEL_RE = /^(\d{4})年（(?:\d{4}年)?\d{1,2}月(?:预测|估计)）$/;

/** Why a sheet cannot be trusted, or null when every sum holds. Figures are rounded to whole 万吨. */
export function checkSheet(sheet: Sheet): string | null {
  if (!LABEL_RE.test(sheet.label)) return `unexpected column label "${sheet.label}"`;
  const missing = FIGURE_KEYS.filter((k) => k !== "yield_per_mu" && sheet[k] == null);
  if (missing.length) return `missing ${missing.join(", ")}`;
  const s = sheet as Record<Figure, number>;
  const off = (a: number, b: number) => Math.abs(a - b) > 0.6;
  if (off(s.total_supply, s.opening_stock + s.production + s.imports)) return "supply does not add up";
  if (off(s.total_demand, s.domestic_consumption + s.exports + s.closing_stock)) return "demand does not add up";
  if (off(s.domestic_consumption, s.fresh + s.processing + s.seed + s.loss)) return "consumption does not add up";
  if (off(s.total_supply, s.total_demand)) return "supply and demand differ";
  if (sheet.yield_per_mu == null || Math.abs(s.production - s.planted_area * s.yield_per_mu) > s.production * 0.01) return "production does not match area and yield";
  return null;
}

/** Two checked readings as one: figures no sum covers stay only when both agree. Null when the readings contradict each other. */
export function settleSheet(a: Sheet, b: Sheet): Sheet | null {
  if (a.label !== b.label || FIGURE_KEYS.some((k) => k !== "yield_per_mu" && a[k] !== b[k])) return null;
  return {
    ...a,
    yield_per_mu: a.yield_per_mu === b.yield_per_mu ? a.yield_per_mu : null,
    wholesale_price: a.wholesale_price === b.wholesale_price ? a.wholesale_price : null,
  };
}

// ───────────── stored report ─────────────

export type SupplyReportRow = ReturnType<typeof reportFromSheet>;

/** The row the dashboard shows. 元/吨 becomes 元/kg; the sheet's price is the year's average, so it has no month. */
export function reportFromSheet(sheet: Sheet, notice: SupplyNotice) {
  const price = /^(\d{4,5})[-–—－~～](\d{4,5})$/.exec(sheet.wholesale_price ?? "");
  const ok = price && Number(price[1]) <= Number(price[2]);
  return {
    meeting: notice.meeting,
    published_on: notice.publishedOn,
    source_url: notice.url,
    forecast_year: Number(sheet.label.slice(0, 4)),
    planted_area: sheet.planted_area,
    yield_per_mu: sheet.yield_per_mu,
    production: sheet.production,
    exports: sheet.exports,
    opening_stock: sheet.opening_stock,
    closing_stock: sheet.closing_stock,
    processing: sheet.processing,
    wholesale_price: ok ? Number(price[1]) / 1000 : null,
    wholesale_price_high: ok ? Number(price[2]) / 1000 : null,
    price_month: null,
    source: "auto" as const,
  };
}

/** The year a meeting's newest forecast is for: from November on, the next year (the December 2025 sheet forecasts 2026). */
export const forecastYearOf = (meeting: string) => Number(addMonths(meeting, 2).slice(0, 4));
