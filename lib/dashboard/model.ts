// The morning screen's numbers, worked out from the stored source rows.
// Pure functions only: the loader fetches the rows, the components draw the result.

import {
  AT_CORE_ROWS,
  FROZEN_DUTY_CN,
  GRADES,
  type GradeKey,
  HS_CODES,
  HS_FROZEN,
  HS_PEELED,
  JIN_PER_KG,
  RECORD_START,
  REGIONS,
  type RegionKey,
} from "@/supabase/functions/_shared/catalog.ts";
import { type Change, baselineFor, change, latestOnOrBefore } from "@/supabase/functions/_shared/compare.ts";
import { addDays, addMonths, dateRange, isWeekday, lastWeekday, monthOf } from "@/supabase/functions/_shared/kst.ts";

import { fmt, greeting, isIsoDay, md, ymLabel, ymd } from "./format";

export type { Change };

// ───────────── input rows ─────────────

export type CmpKey = "d1" | "w1" | "y1";
export type GradePriceRow = { price_date: string; region: string; grade: string; low: number; high: number };
export type ArticleDayRow = { region: string; price_date: string };
export type FxRow = { rate_date: string; currency: "CNY" | "USD"; krw: number };
export type FxMonthRow = { ym: string; currency: "CNY" | "USD"; krw: number };
export type AtDailyRow = {
  trade_date: string;
  item_group: string;
  origin_group: "국산" | "수입";
  volume_kg: number;
  value_krw: number;
  min_krw_per_kg: number | null;
  max_krw_per_kg: number | null;
};
export type AtDayRow = { trade_date: string; markets: number; row_count: number; complete: boolean };
export type KamisDailyRow = {
  survey_date: string;
  kind: "wholesale" | "retail";
  item_code: string;
  item_name: string;
  row_variety: string;
  unit: string | null;
  unit_size: number | null;
  unit_price: number | null;
  krw_per_kg: number | null;
  market_count: number;
};
export type CustomsMonth = { ym: string; confirmed: boolean };
export type CustomsRow = { ym: string; hs_code: string; country_code: string; country_name: string; weight_kg: number; value_usd: number };
/** One settled lot of imported frozen garlic at 서울가락. */
export type FrozenTradeRow = { trade_date: string; unit_name: string | null; total_qty: number; total_price: number };
export type SupplyReport = {
  id: number;
  meeting: string;
  published_on: string;
  source_url: string | null;
  planted_area: number | null;
  yield_per_mu: number | null;
  production: number | null;
  exports: number | null;
  opening_stock: number | null;
  closing_stock: number | null;
  processing: number | null;
  /** 위안/kg; the low end when wholesale_price_high is set. */
  wholesale_price: number | null;
  wholesale_price_high: number | null;
  price_month: string | null;
  /** Read by the collector, or saved by a person. */
  source: "auto" | "manual";
  forecast_year: number | null;
  created_at: string;
  updated_at: string;
};

export type InsightRow = { data_date: string; kind: "ai" | "fallback"; headline: string; points: { change: string; meaning: string }[] };
export type SupplyNoticeRow = { meeting: string; published_on: string };

export type DashboardInput = {
  /** Today in Korea. */
  today: string;
  /** The reference date (기준일) being viewed. */
  date: string;
  /** The latest date any daily source has data for. */
  latest: string;
  cmp: CmpKey;
  /** Daily 원/위안 rates up to the reference date, over the chart range. */
  fx: FxRow[];
  fxMonthly: FxMonthRow[];
  /** All regions' grade prices from about 40 days before the reference date (and a year before that when comparing with last year). */
  china: GradePriceRow[];
  chinaArticles: ArticleDayRow[];
  /** 진샹 종합 일반 혼급 over the chart range. */
  jinxiangHistory: GradePriceRow[];
  atDaily: AtDailyRow[];
  atDays: AtDayRow[];
  kamis: KamisDailyRow[];
  customsMonths: CustomsMonth[];
  /** Per-country rows of the shown and selected months and the same months a year before. */
  imports: CustomsRow[];
  /** All-country totals of the shown month and a year before. */
  totals: { ym: string; hs_code: string; weight_kg: number; value_usd: number }[];
  /** China's 깐마늘 and 냉동 마늘 rows over the chart range. */
  chartImports: CustomsRow[];
  /** Imported frozen garlic settled at 서울가락 in the selected customs month. */
  frozenTrades: FrozenTradeRow[];
  supply: SupplyReport[];
  /** Sheets the ministry has posted, read or not. */
  supplyNotices: SupplyNoticeRow[];
  insight: InsightRow | null;
  ym: string | null;
  country: string | null;
};

// ───────────── shared rules ─────────────

/** How each comparison is worded: alone, before a change ("보다") and after "비교한" ("과"). */
export const CMP: Record<CmpKey, { days: number; ago: string; than: string; withIt: string }> = {
  d1: { days: 1, ago: "하루 전", than: "하루 전보다", withIt: "하루 전과" },
  w1: { days: 7, ago: "일주일 전", than: "일주일 전보다", withIt: "일주일 전과" },
  y1: { days: 365, ago: "1년 전", than: "1년 전보다", withIt: "1년 전과" },
};
export const DEFAULT_CMP: CmpKey = "w1";

/** A baseline further than this before the wanted day is not that day's comparison. */
const BASELINE_SLACK_DAYS = 10;
/** A region whose last quote of a grade is older than this is left out of the table. */
export const QUOTE_DAYS = 10;
/** How far back a value is still shown, with its date, when nothing newer came. */
export const WINDOW_DAYS = 30;
/** Missing weekdays of a daily source that deserve a notice of their own. */
const ALERT_WEEKDAYS = 2;
/** Trades and imports under this weight are folded away. */
const SMALL_KG = 1000;

/** The reference date from the address bar: a real date no later than the latest data, or the latest. */
export function pickDate(param: string | undefined, latest: string): string {
  if (!param || !isIsoDay(param)) return latest;
  return param > latest ? latest : param;
}

export function pickCmp(param: string | undefined): CmpKey {
  return param === "d1" || param === "y1" ? param : DEFAULT_CMP;
}

/**
 * Which customs month to show. A month's figures are confirmed around the 15th
 * of the next month, so from the 15th last month is expected, before it the
 * month before.
 */
export function importMonths(date: string, months: CustomsMonth[], ymParam: string | null) {
  const day = Number(date.slice(8, 10));
  const expected = addMonths(monthOf(date), day >= 15 ? -1 : -2);
  const options = months
    .filter((m) => m.confirmed && m.ym <= expected && m.ym >= monthOf(RECORD_START))
    .map((m) => m.ym)
    .sort()
    .reverse();
  const shown = options[0] ?? null;
  const selected = ymParam && options.includes(ymParam) ? ymParam : shown;
  return { expected, shown, late: shown !== expected, options, selected };
}

/**
 * A change as the screen words it: the same percentage as `change()`, "변동 없음"
 * when flat, and with `amount` the difference between the two values as shown.
 */
export function moved(now: number | null | undefined, base: number | null | undefined, amount?: { unit: string; digits?: number }): Change | null {
  const c = change(now, base);
  if (!c) return null;
  if (c.dir === "flat") return { dir: "flat", text: "– 변동 없음" };
  if (!amount) return c;
  const digits = amount.digits ?? 0;
  const diff = Math.abs(Number(now!.toFixed(digits)) - Number(base!.toFixed(digits)));
  const [mark, pct] = c.text.split(" ");
  return Number(diff.toFixed(digits)) === 0 ? c : { dir: c.dir, text: `${mark} ${fmt(diff, digits)}${amount.unit} (${pct})` };
}

export type Point = { date: string; value: number };

/** The point to compare with, or null when the closest one is too far before the wanted day. */
export function baseline<T extends { date: string }>(points: T[], refDate: string, days: number): T | null {
  const found = baselineFor(points, refDate, days);
  return found && found.date >= addDays(refDate, -days - BASELINE_SLACK_DAYS) ? found : null;
}

const byDate = (a: { date: string }, b: { date: string }) => (a.date < b.date ? -1 : 1);

const cnySeries = new WeakMap<FxRow[], Point[]>();

function cnyPoints(fx: FxRow[]): Point[] {
  let pts = cnySeries.get(fx);
  if (!pts) {
    pts = fx
      .filter((r) => r.currency === "CNY")
      .map((r) => ({ date: r.rate_date, value: Number(r.krw) }))
      .sort(byDate);
    cnySeries.set(fx, pts);
  }
  return pts;
}

/** The 원/위안 rate of the latest day on or before a date. */
export function cnyOn(fx: FxRow[], date: string): Point | null {
  const pts = cnyPoints(fx);
  let lo = 0;
  let hi = pts.length - 1;
  let found: Point | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].date <= date) {
      found = pts[mid];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

const round = (n: number) => Math.round(n);
const monthName = (ym: string) => `${Number(ym.slice(5, 7))}월`;

/** Weekdays after `last` up to and including `date`: the days a daily source still owes. */
function missingWeekdays(last: string, date: string): string[] {
  return last >= date ? [] : dateRange(addDays(last, 1), date).filter(isWeekday);
}

// ───────────── output ─────────────

/** The day a value is from, when it is not the reference day; late when a newer one was due. */
export type AsOf = { text: string; late: boolean } | null;

export type ChinaCell =
  | { kind: "price"; low: number; high: number; krwPerKg: number | null; change: Change | null; date: string; asOf: AsOf; spark: number[] }
  | { kind: "none" };
export type ChinaRegion = { key: RegionKey; ko: string; cn: string; grades: Record<GradeKey, ChinaCell> };

/** Why a price in 원 moved: the price abroad, the exchange rate, and the two together. */
export type Why = { title: string; text: string; parts: { label: string; change: Change }[] };

export type AtRow = { item: string; origin: "국산" | "수입"; kg: number; avg: number; change: Change | null };
export type AtView = {
  date: string | null;
  asOf: AsOf;
  /** A tonne or more that day, most traded first. */
  rows: AtRow[];
  small: AtRow[];
  /** Items of the last weeks that did not trade that day. */
  absent: string[];
};

export type KamisCell = { krwPerKg: number; change: Change | null; asOf: AsOf };
export type KamisRow = { name: string; variety: string; wholesale: KamisCell | null; retail: KamisCell | null };
export type KamisView = { date: string | null; asOf: AsOf; rows: KamisRow[] };

export type ImportRow = {
  country: string;
  countryName: string;
  hsCode: string;
  item: string;
  /** What the item covers, in brackets in the customs name. */
  itemNote: string | null;
  kg: number;
  kusd: number;
  usdPerKg: number | null;
  krwPerKg: number | null;
  /** `none`: nothing came a year before; `unknown`: that month is not on record. */
  yoy: Change | "none" | "unknown";
};

/** China's frozen garlic with duty added, beside what 서울가락 paid in the same month. price + duty = total as shown. */
export type FrozenCost = { month: string; price: number; duty: number; total: number; wholesale: { krwPerKg: number; tons: number } | null };

export type SectionId = "top" | "china" | "domestic" | "trend" | "imports" | "supply";
export type Kpi = {
  name: string;
  sub: string;
  /** The section the number comes from. */
  section: SectionId;
  value: string | null;
  unit: string;
  change: Change | null;
  asOf: AsOf;
  spark: number[];
};
export type KpiGroup = { title: string; basis: string; /** Said instead of a change that has no baseline. */ noBaseline: string; kpis: Kpi[] };
export type Freshness = { label: string; value: string; late: boolean };
export type LateNotice = { title: string; text: string };
export type DailySource = "china" | "at" | "kamis" | "fx";
/** A daily source with a notice of its own: the day last shown and the weekdays it still owes. */
export type LateSource = { source: DailySource; last: string | null; missing: string[] };
/** A source whose newer value is awaited: what is shown for now, and what has not come. */
export type Waiting = { name: string; shown: string; reason: string };
export type ChartSeries = { title: string; short: string; monthly: boolean; /** The last day (or month) of the range. */ end: string; points: Point[] };
export type SupplyCell = { label: string; value: string | null; unit: string; sub: string | null; change?: Change | null };
export type SupplyView = { meetingYm: string; meeting: string; forecast: string | null; cells: SupplyCell[] };

export type InsightView = { headline: string; points: InsightRow["points"]; byAi: boolean; asOf: string };

export type DashboardView = {
  title: string;
  subtitle: string;
  date: string;
  latest: string;
  cmp: CmpKey;
  beforeRecord: boolean;
  alerts: LateNotice[];
  late: LateSource[];
  freshness: Freshness[];
  waiting: Waiting[];
  daily: KpiGroup;
  monthly: KpiGroup;
  china: ChinaRegion[];
  /** 진샹 종합, for each grade that has both days. */
  chinaWhy: Record<GradeKey, Why | null>;
  at: AtView;
  kamis: KamisView;
  charts: ChartSeries[];
  imports: {
    selected: string | null;
    options: { ym: string; label: string }[];
    countries: { code: string; name: string }[];
    country: string;
    rows: ImportRow[];
    /** Under a tonne. */
    small: ImportRow[];
    total: ImportRow | null;
    frozenCost: FrozenCost | null;
    frozenWhy: Why | null;
  };
  supply: SupplyView | null;
  insight: InsightView | null;
};

// ───────────── builders ─────────────

const NO_WHY: Record<GradeKey, Why | null> = { mill: null, ybhj: null, hhj: null, zdhj: null, ls: null };
const NO_IMPORTS = { countries: [], country: "all", rows: [], small: [], total: null, frozenCost: null, frozenWhy: null };

export function buildDashboard(input: DashboardInput): DashboardView {
  const { date, cmp } = input;
  const days = CMP[cmp].days;
  const base = { ...greeting(input.today, date, input.latest), date, latest: input.latest, cmp };
  const group = { title: "", basis: "", noBaseline: "", kpis: [] };
  if (date < RECORD_START) {
    return {
      ...base,
      subtitle: `${ymd(date)} 기록을 찾고 있습니다`,
      beforeRecord: true,
      alerts: [],
      late: [],
      freshness: [],
      waiting: [],
      daily: group,
      monthly: group,
      china: [],
      chinaWhy: NO_WHY,
      at: { date: null, asOf: null, rows: [], small: [], absent: [] },
      kamis: { date: null, asOf: null, rows: [] },
      charts: [],
      imports: { selected: null, options: [], ...NO_IMPORTS },
      supply: null,
      insight: null,
    };
  }

  const months = importMonths(date, input.customsMonths, input.ym);
  const { china, chinaWhy, jinxiang } = buildChina(input, days);
  const at = buildAt(input, days);
  const kamis = buildKamis(input, days);
  const supply = buildSupply(input);
  const { alerts, late, freshness, waiting } = buildStatus(input, { at, kamis, months, supply });

  return {
    ...base,
    beforeRecord: false,
    alerts,
    late,
    freshness,
    waiting,
    daily: {
      title: "매일 바뀌는 값",
      basis: `${md(date)} · ${CMP[cmp].than}`,
      noBaseline: `${CMP[cmp].ago} 자료 없음`,
      kpis: buildDailyKpis(input, days, jinxiang, at),
    },
    monthly: {
      title: "매달 나오는 값",
      basis: `${months.shown ? `${monthName(months.shown)} · ` : ""}1년 전 같은 달보다`,
      noBaseline: "1년 전 자료 없음",
      kpis: buildMonthlyKpis(input, months),
    },
    china,
    chinaWhy,
    at,
    kamis,
    charts: buildCharts(input, months.options),
    imports: {
      selected: months.selected,
      options: months.options.map((ym) => ({ ym, label: ymLabel(ym) })),
      ...buildImports(input, months.selected),
    },
    supply,
    insight: displayInsight(input.insight, supply, chinaWhy.ybhj, CMP[cmp].than, date),
  };
}

// Old generated text is immutable. Rebuild ambiguous comparisons at read time,
// including already cached morning notes, from the same evidence as the table.
function displayInsight(row: InsightRow | null, supply: SupplyView | null, why: Why | null, than: string, date: string): InsightView | null {
  if (!row) return null;
  const text = [row.headline, ...row.points.flatMap(p => [p.change,p.meaning])].join(" ");
  if (row.kind === "ai" && (/재고|전망|물량 확보|수익|이윤/.test(text) ||
    row.points.some(p => /산지|진샹|중국 값/.test(p.change) && p.change.includes("%") && !/위안|원화/.test(p.change)))) {
    const points = [];
    if (why) points.push({
      change: "진샹 일반 혼급 · " + than + " " + why.parts.map(p => p.label + " " + p.change.text).join(" · "),
      meaning: why.text,
    });
    const stock = supply?.cells.find(c => c.label === "연말 재고");
    if (stock?.value && supply?.forecast) points.push({
      change: "중국 " + supply.forecast + " · 연말 재고 " + stock.value + stock.unit + (stock.change ? " (연초 재고 대비 " + stock.change.text + ")" : ""),
      meaning: "중국 농업농촌부 " + supply.meeting + " 발표 기준입니다. 연말 실적은 아직 이 자료에서 확인할 수 없습니다.",
    });
    if (!points.length) return null;
    return { headline: why ? "진샹의 현지 가격과 원화 환산 가격 비교" : "중국 정부의 연말 재고 전망", points, byAi: false, asOf: md(date) + "까지의 자료" };
  }
  return { headline: row.headline, points: row.points, byAi: row.kind === "ai", asOf: md(row.data_date) + "까지의 자료" };
}

/** The day a daily value is from; `due` is the day it should have been from. */
function asOf(valueDate: string, date: string, due: string): AsOf {
  return valueDate === date ? null : { text: `${md(valueDate)} 값`, late: valueDate < due };
}

/** How many days running, in words people say aloud. */
function running(n: number): string {
  return `${{ 2: "이틀", 3: "사흘", 4: "나흘" }[n] ?? `${n}일`}째`;
}

/** Where each source stands, and a notice for a daily source that has owed two weekdays or more. */
function buildStatus(input: DashboardInput, ctx: { at: AtView; kamis: KamisView; months: ReturnType<typeof importMonths>; supply: SupplyView | null }) {
  const { date } = input;
  const viewingLatest = date === input.latest;
  const alerts: LateNotice[] = [];
  const overdue: LateSource[] = [];
  const notice = (key: DailySource, name: string, source: string, last: string | null, shownDate = last) => {
    if (!last) {
      overdue.push({ source: key, last, missing: [] });
      if (viewingLatest) alerts.push({ title: `${name} 값이 들어오지 않고 있습니다`, text: `최근 한 달 동안 받은 자료가 없습니다. ${source} 다시 자료를 올리면 자동으로 채워집니다.` });
      return;
    }
    const missing = missingWeekdays(last, date);
    if (missing.length < ALERT_WEEKDAYS) return;
    overdue.push({ source: key, last: shownDate ?? last, missing });
    alerts.push({
      title: `${name} 값이 ${running(missing.length)} 들어오지 않았습니다`,
      text: `마지막으로 받은 ${md(shownDate ?? last)} 값을 보여 드립니다.${viewingLatest ? ` ${source} 다시 자료를 올리면 자동으로 채워집니다.` : ""}`,
    });
  };
  const shownDay = (d: string | null, late: boolean) => (d ? `${md(d)}${late ? " 값입니다. 새 자료가 아직 없습니다" : ""}` : "자료 없음");

  // China: each region posts its own article
  const posted = REGIONS.map((r) => ({ ko: r.ko, date: latestArticle(input, r.key) }));
  const newest = posted.reduce<string | null>((m, r) => (r.date && (!m || r.date > m) ? r.date : m), null);
  const behind = posted.filter((r) => r.date !== date);
  let chinaText = shownDay(newest, newest !== date);
  if (newest && behind.length && !posted.every((r) => r.date === newest)) {
    const days = [...new Set(behind.map((r) => r.date))].sort().reverse();
    chinaText = days
      .map((d) => {
        const names = behind.filter((r) => r.date === d).map((r) => r.ko);
        return d ? `${names.length}곳은 ${md(d)} 값입니다 (${names.join(", ")})` : `${names.length}곳은 최근 ${WINDOW_DAYS}일 시세가 없습니다 (${names.join(", ")})`;
      })
      .join(". ");
  }
  notice("china", "중국 산지 시세", "大蒜网이", newest);

  const collected = input.atDays.filter((d) => d.complete && d.trade_date <= date).reduce<string | null>((m, d) => (!m || d.trade_date > m ? d.trade_date : m), null);
  notice("at", "국내 도매시장", "aT가", ctx.at.date && collected, ctx.at.date);
  notice("kamis", "도·소매 조사 가격(KAMIS)", "KAMIS가", ctx.kamis.date);
  const cny = cnyOn(input.fx, date);
  notice("fx", "환율", "한국은행이", cny?.date ?? null);

  const unread = viewingLatest ? input.supplyNotices.filter((n) => !input.supply.some((r) => r.meeting === n.meeting)).sort((a, b) => (a.meeting < b.meeting ? 1 : -1))[0] : undefined;
  const { at, kamis, months, supply } = ctx;
  const atLate = !at.date || !!at.asOf?.late;
  const kamisLate = !kamis.date || !!kamis.asOf?.late;
  const fxLate = !cny || cny.date < lastWeekday(date);
  const freshness: Freshness[] = [
    { label: "중국 산지 시세 (大蒜网)", value: chinaText, late: behind.length > 0 },
    { label: "전국 도매시장 거래가 (aT)", value: shownDay(at.date, atLate), late: atLate },
    { label: "도·소매 조사 가격 (KAMIS)", value: shownDay(kamis.date, kamisLate), late: kamisLate },
    {
      label: "수입 통계 (관세청)",
      value: months.shown ? `${ymLabel(months.shown)}분${months.late ? `입니다. ${monthName(months.expected)}분은 아직 확정되지 않았습니다` : ""}` : "자료 없음",
      late: months.late,
    },
    {
      label: "중국 수급표",
      value: `${supply ? `${ymLabel(supply.meetingYm)} 발표` : "자료 없음"}${unread ? `. 새 발표(${ymLabel(unread.meeting)})를 아직 읽지 못했습니다` : ""}`,
      late: !supply || !!unread,
    },
    { label: "환율", value: shownDay(cny?.date ?? null, fxLate), late: fxLate },
  ];
  const day = (d: string | null) => (d ? `${md(d)} 값` : "자료 없음");
  const waiting: Waiting[] = [
    ...[...new Set(behind.map((r) => r.date))]
      .sort()
      .reverse()
      .map((d) => {
        const names = behind.filter((r) => r.date === d).map((r) => r.ko);
        return { name: `중국 산지 ${names.length}곳`, shown: day(d), reason: `${names.join(", ")}의 새 시세 글을 아직 받지 못했습니다` };
      }),
    ...(atLate ? [{ name: "도매시장 거래가 (aT)", shown: day(at.date), reason: "그 뒤의 거래 자료를 아직 다 받지 못했습니다" }] : []),
    ...(kamisLate ? [{ name: "도·소매 조사 가격 (KAMIS)", shown: day(kamis.date), reason: "그 뒤에 조사한 값을 아직 받지 못했습니다" }] : []),
    ...(fxLate ? [{ name: "원/위안 환율", shown: day(cny?.date ?? null), reason: "그 뒤의 환율을 아직 받지 못했습니다" }] : []),
    ...(months.late
      ? [{ name: "수입 통계 (관세청)", shown: months.shown ? `${ymLabel(months.shown)}분` : "자료 없음", reason: `${monthName(months.expected)}분이 아직 확정되지 않았습니다` }]
      : []),
    ...(!supply || unread
      ? [{ name: "중국 수급표", shown: supply ? `${ymLabel(supply.meetingYm)} 발표` : "자료 없음", reason: unread ? `새 발표(${ymLabel(unread.meeting)})를 아직 읽지 못했습니다` : "받은 발표가 없습니다" }]
      : []),
  ];
  return { alerts, late: overdue, freshness, waiting };
}

/** The last day a region posted anything, within the window. */
function latestArticle(input: DashboardInput, region: RegionKey): string | null {
  const from = addDays(input.date, -WINDOW_DAYS);
  let last: string | null = null;
  const see = (d: string) => {
    if (d <= input.date && d >= from && (!last || d > last)) last = d;
  };
  for (const a of input.chinaArticles) if (a.region === region) see(a.price_date);
  for (const p of input.china) if (p.region === region) see(p.price_date);
  return last;
}

export type ChinaPoint = { date: string; low: number; high: number; mid: number; rate: number | null; krw: number | null };

/** A quote in 위안/근 with its day's exchange rate and the 원/kg it comes to. */
export function chinaPoint(r: Pick<GradePriceRow, "price_date" | "low" | "high">, fx: FxRow[]): ChinaPoint {
  const low = Number(r.low);
  const high = Number(r.high);
  const mid = (low + high) / 2;
  const rate = cnyOn(fx, r.price_date)?.value ?? null;
  return { date: r.price_date, low, high, mid, rate, krw: rate == null ? null : mid * JIN_PER_KG * rate };
}

function buildChina(input: DashboardInput, days: number) {
  const { date } = input;
  const series = new Map<string, ChinaPoint[]>();
  for (const r of input.china) {
    if (r.price_date > date) continue;
    const key = `${r.region}|${r.grade}`;
    const pts = series.get(key) ?? [];
    pts.push(chinaPoint(r, input.fx));
    series.set(key, pts);
  }
  for (const pts of series.values()) pts.sort(byDate);
  const of = (region: RegionKey, grade: GradeKey) => series.get(`${region}|${grade}`) ?? [];

  const china: ChinaRegion[] = REGIONS.map((region) => {
    const grades = {} as Record<GradeKey, ChinaCell>;
    for (const g of GRADES) {
      const pts = of(region.key, g.key);
      const cur = pts.at(-1);
      grades[g.key] =
        cur && cur.date >= addDays(date, -QUOTE_DAYS)
          ? {
              kind: "price",
              low: cur.low,
              high: cur.high,
              krwPerKg: cur.krw == null ? null : round(cur.krw),
              change: moved(cur.krw, baseline(pts, cur.date, days)?.krw),
              date: cur.date,
              asOf: asOf(cur.date, date, date),
              spark: spark(pts.map((p) => ({ date: p.date, value: p.krw })), date),
            }
          : { kind: "none" };
    }
    return { key: region.key, ko: region.ko, cn: region.cn, grades };
  });

  const chinaWhy = { ...NO_WHY };
  for (const g of GRADES) {
    const pts = of("jinxiang", g.key);
    const cur = pts.at(-1);
    const prev = cur && cur.date >= addDays(date, -QUOTE_DAYS) ? baseline(pts, cur.date, days) : null;
    if (!cur || !prev) continue;
    chinaWhy[g.key] = explain(`진샹 ${g.ko}, 왜 변했나`, {
      price: { name: "중국 값", label: "중국 값 (위안)", change: moved(cur.mid, prev.mid) },
      rate: { label: "원/위안 환율", change: moved(cur.rate, prev.rate) },
      krw: { name: "원화로는", label: "원화로 본 값", change: moved(cur.krw, prev.krw) },
    });
  }
  return { china, chinaWhy, jinxiang: of("jinxiang", "ybhj") };
}

/** The last 30 days' values, for the small line beside a number. */
function spark(points: { date: string; value: number | null }[], date: string): number[] {
  const from = addDays(date, -WINDOW_DAYS + 1);
  return points.flatMap((p) => (p.value != null && p.date >= from && p.date <= date ? [p.value] : []));
}

const PCT = /[\d.,]+%/;

/** Splits a change in 원 into the price abroad and the exchange rate, and says in a sentence which way each pulled. */
function explain(
  title: string,
  x: { price: { name: string; label: string; change: Change | null }; rate: { label: string; change: Change | null }; krw: { name: string; label: string; change: Change | null } },
): Why | null {
  const [p, r, k] = [x.price.change, x.rate.change, x.krw.change];
  if (!p || !r || !k) return null;
  const did = (c: Change) => (c.dir === "up" ? "올랐습니다" : "내렸습니다");
  const pulling = (c: Change) => (c.dir === "up" ? "올라" : "내려");
  const pct = k.text.match(PCT)?.[0] ?? "";
  const opposite = p.dir !== "flat" && r.dir !== "flat" && p.dir !== r.dir;
  let cause: string;
  if (p.dir === "flat" && r.dir === "flat") cause = `${x.price.name}과 환율이 모두 거의 그대로여서`;
  else if (p.dir === "flat") cause = `${x.price.name}은 그대로인데 환율이 ${pulling(r)}`;
  else if (r.dir === "flat") cause = `환율은 그대로인데 ${x.price.name}이 ${pulling(p)}`;
  else if (opposite) cause = `${x.price.name}은 ${p.dir === "up" ? "올랐지만" : "내렸지만"} 환율이 ${pulling(r)}`;
  else cause = `${x.price.name}과 환율이 모두 ${pulling(p)}`;
  const result = k.dir === "flat" ? "거의 그대로입니다." : `${pct}${opposite && k.dir === p.dir ? "만" : ""} ${did(k)}.`;
  return {
    title,
    text: `${cause} ${x.krw.name} ${result}`,
    parts: [
      { label: x.price.label, change: p },
      { label: x.rate.label, change: r },
      { label: x.krw.label, change: k },
    ],
  };
}

export type AtPoint = Point & { kg: number };

/** A day's average of an item group at the wholesale markets, only for days whose trades were all collected. */
export function atSeries(input: Pick<DashboardInput, "atDays" | "atDaily" | "date">, item: string, origin: string): AtPoint[] {
  const complete = new Set(input.atDays.filter((d) => d.complete).map((d) => d.trade_date));
  return input.atDaily
    .filter((r) => r.item_group === item && r.origin_group === origin && r.trade_date <= input.date && Number(r.volume_kg) > 0 && complete.has(r.trade_date))
    .map((r) => ({ date: r.trade_date, kg: Number(r.volume_kg), value: Number(r.value_krw) / Number(r.volume_kg) }))
    .sort(byDate);
}

/** The last day whose trades were all collected. A day the markets were closed is collected too, with nothing in it. */
function buildAt(input: DashboardInput, days: number): AtView {
  const { date } = input;
  const complete = new Set(input.atDays.filter((d) => d.complete).map((d) => d.trade_date));
  const shown = [...new Set(input.atDaily.map((r) => r.trade_date))].filter((d) => d <= date && complete.has(d)).sort().at(-1) ?? null;
  if (!shown) return { date: null, asOf: null, rows: [], small: [], absent: [] };

  const since = addDays(date, -45);
  const combos = new Map(AT_CORE_ROWS.map((c) => [`${c.item}|${c.origin}`, c]));
  for (const r of input.atDaily) {
    if (r.trade_date >= since && r.trade_date <= date) combos.set(`${r.item_group}|${r.origin_group}`, { item: r.item_group, origin: r.origin_group });
  }
  const rows: AtRow[] = [];
  const absent: string[] = [];
  for (const { item, origin } of combos.values()) {
    const pts = atSeries(input, item, origin);
    const cur = pts.find((p) => p.date === shown);
    if (cur) rows.push({ item, origin, kg: cur.kg, avg: round(cur.value), change: moved(cur.value, baseline(pts, shown, days)?.value) });
    else absent.push(`${item} ${origin}`);
  }
  rows.sort((a, b) => b.kg - a.kg);
  return {
    date: shown,
    asOf: shown === date ? null : { text: `${md(shown)} 값`, late: !complete.has(date) },
    rows: rows.filter((r) => r.kg >= SMALL_KG),
    small: rows.filter((r) => r.kg < SMALL_KG),
    absent: absent.sort((a, b) => a.localeCompare(b, "ko")),
  };
}

export function kamisSeries(input: Pick<DashboardInput, "kamis" | "date">, item: string, variety: string, kind: "wholesale" | "retail"): Point[] {
  return input.kamis
    .filter((r) => r.item_code === item && r.row_variety === variety && r.kind === kind && r.krw_per_kg != null && r.survey_date <= input.date)
    .map((r) => ({ date: r.survey_date, value: Number(r.krw_per_kg) }))
    .sort(byDate);
}

function buildKamis(input: DashboardInput, days: number): KamisView {
  const { date } = input;
  const recent = input.kamis.filter((r) => r.survey_date <= date && r.survey_date >= addDays(date, -45));
  const shown = recent.reduce<string | null>((m, r) => (!m || r.survey_date > m ? r.survey_date : m), null);
  if (!shown) return { date: null, asOf: null, rows: [] };

  const keys = new Map(recent.map((r) => [`${r.item_code}|${r.row_variety}`, { item: r.item_code, variety: r.row_variety }]));
  const cell = (item: string, variety: string, kind: "wholesale" | "retail"): KamisCell | null => {
    const pts = kamisSeries(input, item, variety, kind);
    const cur = pts.at(-1);
    if (!cur || cur.date < addDays(shown, -QUOTE_DAYS)) return null;
    return { krwPerKg: round(cur.value), change: moved(cur.value, baseline(pts, cur.date, days)?.value), asOf: asOf(cur.date, shown, shown) };
  };
  const rows = [...keys.values()]
    // 258 깐마늘 first, then 244 피마늘 by variety
    .sort((a, b) => b.item.localeCompare(a.item) || a.variety.localeCompare(b.variety, "ko"))
    .map(({ item, variety }) => ({
      name: item === "258" ? "깐마늘" : "피마늘",
      variety: item === "258" ? "국산" : variety.replace(/^(.+)\((.+)\)$/, "$1 $2종"),
      wholesale: cell(item, variety, "wholesale"),
      retail: cell(item, variety, "retail"),
    }));
  return { date: shown, asOf: asOf(shown, date, lastWeekday(date)), rows };
}

// ───────────── customs ─────────────

/** "깐마늘 (신선·냉장)" → the name and what it covers. */
const HS_NAME = new Map(
  HS_CODES.map((h) => {
    const [, item, note] = h.name.match(/^(.+?)(?: \((.+)\))?$/)!;
    return [h.code, { item, itemNote: note ?? null }];
  }),
);

const sum = <T,>(rows: T[], of: (r: T) => number) => rows.reduce((s, r) => s + of(r), 0);
const kgOf = (r: { weight_kg: number }) => Number(r.weight_kg);
const usdOf = (r: { value_usd: number }) => Number(r.value_usd);

function usdMonthly(input: DashboardInput, ym: string): number | null {
  const r = input.fxMonthly.find((m) => m.currency === "USD" && m.ym === ym);
  return r ? Number(r.krw) : null;
}

/** The same month a year before, when its figures are on record. */
function lastYearOf(input: DashboardInput, ym: string): string | null {
  const prev = addMonths(ym, -12);
  return input.customsMonths.some((m) => m.ym === prev && m.confirmed) ? prev : null;
}

/** One item from China in a month: 달러/kg, that month's 원/달러 and 원/kg. */
function chinaUnitPrice(input: DashboardInput, ym: string | null, hs: string) {
  const rows = ym ? input.imports.filter((r) => r.ym === ym && r.country_code === "CN" && r.hs_code === hs) : [];
  const kg = sum(rows, kgOf);
  const rate = ym ? usdMonthly(input, ym) : null;
  if (kg <= 0 || rate == null) return null;
  const usd = sum(rows, usdOf) / kg;
  return { usd, rate, krw: usd * rate };
}

function buildImports(input: DashboardInput, ym: string | null): Omit<DashboardView["imports"], "selected" | "options"> {
  if (!ym) return NO_IMPORTS;
  const lastYear = lastYearOf(input, ym);
  const cur = input.imports.filter((r) => r.ym === ym && kgOf(r) > 0);
  const prev = input.imports.filter((r) => r.ym === lastYear);
  const byCountry = new Map<string, { code: string; name: string; kg: number }>();
  for (const r of cur) {
    const c = byCountry.get(r.country_code) ?? { code: r.country_code, name: r.country_name, kg: 0 };
    c.kg += kgOf(r);
    byCountry.set(r.country_code, c);
  }
  const countries = [...byCountry.values()].sort((a, b) => b.kg - a.kg).map(({ code, name }) => ({ code, name }));
  const country = input.country && byCountry.has(input.country) ? input.country : "all";
  const rate = usdMonthly(input, ym);

  const row = (now: CustomsRow[], before: CustomsRow[], label: Pick<ImportRow, "country" | "countryName" | "hsCode" | "item" | "itemNote">): ImportRow => {
    const kg = sum(now, kgOf);
    const usd = sum(now, usdOf);
    const pkg = sum(before, kgOf);
    const usdPerKg = kg > 0 ? usd / kg : null;
    return {
      ...label,
      kg,
      kusd: usd / 1000,
      usdPerKg,
      krwPerKg: usdPerKg != null && rate != null ? round(usdPerKg * rate) : null,
      yoy: !lastYear ? "unknown" : (moved(kg, pkg) ?? "none"),
    };
  };
  const picked = cur.filter((r) => country === "all" || r.country_code === country);
  const rows = picked
    .sort((a, b) => kgOf(b) - kgOf(a))
    .map((r) =>
      row(
        [r],
        prev.filter((p) => p.country_code === r.country_code && p.hs_code === r.hs_code),
        { country: r.country_code, countryName: r.country_name, hsCode: r.hs_code, ...(HS_NAME.get(r.hs_code) ?? { item: r.hs_code, itemNote: null }) },
      ),
    );
  const total =
    rows.length > 1
      ? row(
          picked,
          prev.filter((p) => country === "all" || p.country_code === country),
          { country: "", countryName: "", hsCode: "", item: "합계", itemNote: null },
        )
      : null;
  const ofChina = country === "all" || country === "CN";
  return {
    countries,
    country,
    rows: rows.filter((r) => r.kg >= SMALL_KG),
    small: rows.filter((r) => r.kg < SMALL_KG),
    total,
    frozenCost: ofChina ? buildFrozenCost(input, ym) : null,
    frozenWhy: ofChina ? buildFrozenWhy(input, ym, lastYear) : null,
  };
}

function buildFrozenCost(input: DashboardInput, ym: string): FrozenCost | null {
  const frozen = chinaUnitPrice(input, ym, HS_FROZEN);
  if (!frozen) return null;
  const lots = input.frozenTrades.filter((t) => monthOf(t.trade_date) === ym && t.unit_name?.toLowerCase() === "kg" && Number(t.total_qty) > 0);
  const kg = sum(lots, (t) => Number(t.total_qty));
  const price = round(frozen.krw);
  const total = round(frozen.krw * (1 + FROZEN_DUTY_CN));
  return {
    month: monthName(ym),
    price,
    duty: total - price,
    total,
    wholesale: kg > 0 ? { krwPerKg: round(sum(lots, (t) => Number(t.total_price)) / kg), tons: kg / 1000 } : null,
  };
}

function buildFrozenWhy(input: DashboardInput, ym: string, lastYear: string | null): Why | null {
  const now = chinaUnitPrice(input, ym, HS_FROZEN);
  const before = chinaUnitPrice(input, lastYear, HS_FROZEN);
  if (!now || !before) return null;
  const krw = moved(now.krw, before.krw);
  const why = explain(`1년 전보다 왜 ${krw?.dir === "up" ? "비싸졌나" : krw?.dir === "down" ? "싸졌나" : "그대로인가"}`, {
    price: { name: "달러 가격", label: "달러 가격", change: moved(now.usd, before.usd) },
    rate: { label: "원/달러 환율", change: moved(now.rate, before.rate) },
    krw: { name: "원화 가격은", label: "원화 수입 가격", change: krw },
  });
  if (!why) return null;
  const [p, r] = why.parts.map((x) => x.change);
  if (p.dir === "flat" || p.dir !== r.dir) return why;
  const byPrice = Math.abs(now.usd / before.usd - 1) >= Math.abs(now.rate / before.rate - 1);
  return { ...why, text: `${why.text} ${byPrice ? "달러 가격이" : "환율이"} ${p.dir === "up" ? "오른" : "내린"} 영향이 더 큽니다.` };
}

// ───────────── overview ─────────────

function buildDailyKpis(input: DashboardInput, days: number, jinxiang: ChinaPoint[], at: AtView): Kpi[] {
  const { date } = input;
  const weekday = lastWeekday(date);
  const kpi = (
    label: Pick<Kpi, "name" | "sub" | "section" | "unit">,
    all: { date: string; value: number | null }[],
    due: string,
    digits = 0,
  ): Kpi => {
    const pts = all.filter((p): p is Point => p.value != null && p.date <= date);
    const cur = latestOnOrBefore(pts, date);
    if (!cur || cur.date < addDays(date, -WINDOW_DAYS)) return { ...label, value: null, change: null, asOf: null, spark: [] };
    return {
      ...label,
      value: fmt(cur.value, digits),
      change: moved(cur.value, baseline(pts, cur.date, days)?.value, { unit: "원", digits }),
      asOf: asOf(cur.date, date, due),
      spark: spark(pts, date),
    };
  };
  return [
    kpi(
      { name: "진샹 일반 혼급", sub: "중국 산지", section: "china", unit: "원/kg" },
      jinxiang.map((p) => ({ date: p.date, value: p.krw })),
      date,
    ),
    kpi({ name: "깐마늘 도매가", sub: "국산 · 도매시장", section: "domestic", unit: "원/kg" }, atSeries(input, "깐마늘", "국산"), at.asOf?.late ? date : (at.date ?? date)),
    kpi({ name: "깐마늘 소매가", sub: "국산 · 소매 조사", section: "domestic", unit: "원/kg" }, kamisSeries(input, "258", "", "retail"), weekday),
    kpi({ name: "원/위안 환율", sub: "1위안에", section: "china", unit: "원" }, cnyPoints(input.fx), weekday, 2),
  ];
}

function buildMonthlyKpis(input: DashboardInput, months: ReturnType<typeof importMonths>): Kpi[] {
  const { shown } = months;
  const lastYear = shown ? lastYearOf(input, shown) : null;
  const late: AsOf = shown && months.late ? { text: `${monthName(shown)} 값`, late: true } : null;
  const unitPrice = (name: string, hs: string): Kpi => {
    const now = chinaUnitPrice(input, shown, hs);
    return {
      name,
      sub: "중국산",
      section: "imports",
      value: now ? fmt(now.krw) : null,
      unit: "원/kg",
      change: now ? moved(now.krw, chinaUnitPrice(input, lastYear, hs)?.krw, { unit: "원" }) : null,
      asOf: late,
      spark: [],
    };
  };
  const tonsIn = (ym: string | null) => sum(input.totals.filter((t) => t.ym === ym), kgOf) / 1000;
  const tons = tonsIn(shown);
  return [
    unitPrice("냉동 마늘 수입 가격", HS_FROZEN),
    unitPrice("깐마늘 수입 가격", HS_PEELED),
    {
      name: "마늘 수입량",
      sub: "모든 수출국",
      section: "imports",
      value: shown && tons > 0 ? fmt(tons) : null,
      unit: "톤",
      change: shown ? moved(tons, tonsIn(lastYear), { unit: "톤" }) : null,
      asOf: late,
      spark: [],
    },
  ];
}

/** `months`: the confirmed months up to the shown one; a month still being collected is not drawn. */
function buildCharts(input: DashboardInput, months: string[]): ChartSeries[] {
  const confirmed = new Set(months);
  const jinxiang = input.jinxiangHistory
    .filter((r) => r.price_date <= input.date)
    .flatMap((r) => {
      const p = chinaPoint(r, input.fx);
      return p.krw == null ? [] : [{ date: p.date, value: p.krw }];
    })
    .sort(byDate);
  const monthly = (hs: string): Point[] =>
    [...confirmed].sort().flatMap((ym) => {
      const rows = input.chartImports.filter((r) => r.hs_code === hs && r.country_code === "CN" && r.ym === ym);
      const kg = sum(rows, kgOf);
      const usd = usdMonthly(input, ym);
      return kg > 0 && usd != null ? [{ date: `${ym}-01`, value: (sum(rows, usdOf) / kg) * usd }] : [];
    });
  const end = months[0] ? `${months[0]}-01` : input.date;
  return [
    { title: "중국 진샹 일반 혼급", short: "진샹", monthly: false, end: input.date, points: jinxiang },
    { title: "중국산 냉동 마늘 수입 가격", short: "냉동 수입", monthly: true, end, points: monthly(HS_FROZEN) },
    { title: "중국산 깐마늘 수입 가격", short: "깐마늘 수입", monthly: true, end, points: monthly(HS_PEELED) },
  ];
}

/** The report to show: the latest one published by the reference day (by today when viewing the latest day). */
export function currentSupply(reports: SupplyReport[], date: string, latest: string, today: string) {
  const until = date === latest ? today : date;
  const sorted = [...reports].filter((r) => r.published_on <= until).sort((a, b) => (a.published_on < b.published_on ? 1 : -1));
  return { current: sorted[0] ?? null, previous: sorted[1] ?? null };
}

function buildSupply(input: DashboardInput): SupplyView | null {
  const { current: r, previous } = currentSupply(input.supply, input.date, input.latest, input.today);
  if (!r) return null;
  const n = (v: number | null) => (v == null ? null : Number(v));
  const cny = cnyOn(input.fx, input.date);
  const exportDiff = previous && n(previous.exports) != null && n(r.exports) != null ? n(r.exports)! - n(previous.exports)! : null;
  const price = [n(r.wholesale_price), n(r.wholesale_price_high)].filter((v): v is number => v != null);
  const priceMonth = r.price_month ? monthName(r.price_month) : null;
  return {
    meetingYm: r.meeting,
    meeting: `${ymLabel(r.meeting)} 회의`,
    forecast: r.forecast_year == null ? null : `${r.forecast_year}년 전망`,
    cells: [
      { label: "재배면적", value: n(r.planted_area) == null ? null : fmt(n(r.planted_area)!), unit: "만 무", sub: n(r.planted_area) == null ? null : `약 ${fmt(n(r.planted_area)! / 15, 1)}만 헥타르` },
      { label: "생산량", value: n(r.production) == null ? null : fmt(n(r.production)!), unit: "만 톤", sub: n(r.yield_per_mu) == null ? null : `1무당 ${fmt(n(r.yield_per_mu)!, 2)}톤 수확` },
      {
        label: "연말 재고",
        value: n(r.closing_stock) == null ? null : fmt(n(r.closing_stock)!),
        unit: "만 톤",
        sub: n(r.opening_stock) == null ? null : "연초 재고 대비",
        change: moved(n(r.closing_stock), n(r.opening_stock)),
      },
      {
        label: "수출량",
        value: n(r.exports) == null ? null : fmt(n(r.exports)!),
        unit: "만 톤",
        sub: exportDiff == null ? null : exportDiff === 0 ? "지난 발표와 같음" : `지난 발표보다 ${fmt(Math.abs(exportDiff))}만 톤 ${exportDiff > 0 ? "많음" : "적음"}`,
      },
      {
        label: `전국 도매 평균가${priceMonth ? ` (${priceMonth})` : ""}`,
        value: price.length ? price.map((v) => fmt(v, v % 1 ? 2 : 0)).join("–") : null,
        unit: "위안/kg",
        sub: price.length && cny ? `약 ${price.map((v) => fmt(round(v * cny.value))).join("–")}원/kg` : null,
      },
    ],
  };
}
