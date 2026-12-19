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
import { addDays, addMonths, lastWeekday, monthOf } from "@/supabase/functions/_shared/kst.ts";

import { fmt, greeting, isIsoDay, joinAnd, md, ymLabel, ymd } from "./format";

export { type Change, baselineFor, change };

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
  /** Daily rates up to the reference date: CNY for the price history, USD for the KPI. */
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

export const CMP: Record<CmpKey, { days: number; toggle: string; header: string }> = {
  d1: { days: 1, toggle: "전일 대비", header: "전일 대비" },
  w1: { days: 7, toggle: "전주 대비", header: "전주 대비" },
  y1: { days: 365, toggle: "전년 같은 날", header: "전년 같은 날 대비" },
};

/** The reference date from the address bar: a real date no later than the latest data, or the latest. */
export function pickDate(param: string | undefined, latest: string): string {
  if (!param || !isIsoDay(param)) return latest;
  return param > latest ? latest : param;
}

export function pickCmp(param: string | undefined): CmpKey {
  return param === "w1" || param === "y1" ? param : "d1";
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

const fxSeries = new WeakMap<FxRow[], Record<string, { date: string; krw: number }[]>>();

/** The rate of the latest day on or before a date. */
function rateOn(fx: FxRow[], currency: "CNY" | "USD", date: string): { date: string; krw: number } | null {
  let by = fxSeries.get(fx);
  if (!by) {
    by = { CNY: [], USD: [] };
    for (const r of fx) by[r.currency].push({ date: r.rate_date, krw: Number(r.krw) });
    for (const k of Object.keys(by)) by[k].sort((a, b) => (a.date < b.date ? -1 : 1));
    fxSeries.set(fx, by);
  }
  const pts = by[currency];
  let lo = 0;
  let hi = pts.length - 1;
  let found: { date: string; krw: number } | null = null;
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
const tons = (kg: number) => Math.round(kg / 10) / 100; // two decimals, so 40 kg reads 0.04톤

// ───────────── output ─────────────

export type ChinaCell =
  | { kind: "price"; low: number; high: number; krwPerKg: number | null; change: Change | null; date: string; late: boolean; spark: number[] }
  | { kind: "none" };
export type ChinaRegion = { key: RegionKey; ko: string; cn: string; date: string | null; late: boolean; grades: Record<GradeKey, ChinaCell> };

export type AtRow =
  | { kind: "trade"; item: string; origin: "국산" | "수입"; tons: number; avg: number; min: number | null; max: number | null; change: Change | null; date: string; late: boolean }
  | { kind: "none"; item: string; origin: "국산" | "수입"; date: string | null; late: boolean };

export type KamisCell = { price: number; unit: string; krwPerKg: number | null };
export type KamisRow = { name: string; wholesale: KamisCell | null; retail: KamisCell | null; change: Change | null; date: string | null; late: boolean };

export type ImportRow = {
  country: string;
  countryName: string;
  hsCode: string;
  item: string;
  tons: number;
  kusd: number;
  usdPerKg: number | null;
  krwPerKg: number | null;
  yoy: Change | null;
  noLastYear: boolean;
};

/** China's frozen garlic with duty added, beside what 서울가락 paid in the same month. */
export type FrozenCost = { month: string; krwPerKg: number; wholesale: { krwPerKg: number; tons: number } | null };
export type Kpi = { label: string; value: string | null; unit: string; sub: string; change: Change | null; asOf: string; late: boolean };
export type Freshness = { label: string; value: string; late: boolean };
export type ChartSeries = { title: string; unit: string; monthly: boolean; points: { date: string; value: number }[] };
export type SupplyCell = { label: string; value: string | null; unit: string; sub: string | null; change?: Change | null };
export type SupplyView = { meetingYm: string; meeting: string; publishedOn: string; forecast: string | null; origin: string; cells: SupplyCell[] };

export type InsightView = { headline: string; points: InsightRow["points"]; byAi: boolean; asOf: string };

export type DashboardView = {
  greeting: string;
  date: string;
  latest: string;
  cmp: CmpKey;
  beforeRecord: boolean;
  alerts: string[];
  freshness: Freshness[];
  kpis: Kpi[];
  china: ChinaRegion[];
  at: AtRow[];
  kamis: KamisRow[];
  charts: ChartSeries[];
  imports: {
    selected: string | null;
    options: { ym: string; label: string }[];
    countries: { code: string; name: string }[];
    country: string;
    rows: ImportRow[];
    total: ImportRow | null;
    frozenCost: FrozenCost | null;
  };
  supply: SupplyView | null;
  insight: InsightView | null;
};

// ───────────── builders ─────────────

export function buildDashboard(input: DashboardInput): DashboardView {
  const { date, cmp } = input;
  const days = CMP[cmp].days;
  const base = {
    greeting: greeting(input.today, date, input.latest),
    date,
    latest: input.latest,
    cmp,
  };
  if (date < RECORD_START) {
    return {
      ...base,
      greeting: `${ymd(date)} 자료를 찾고 있습니다`,
      beforeRecord: true,
      alerts: [],
      freshness: [],
      kpis: [],
      china: [],
      at: [],
      kamis: [],
      charts: [],
      imports: { selected: null, options: [], countries: [], country: "all", rows: [], total: null, frozenCost: null },
      supply: null,
      insight: null,
    };
  }

  const alerts: string[] = [];
  const china = buildChina(input, days);
  const at = buildAt(input, days);
  const kamis = buildKamis(input, days);
  const months = importMonths(date, input.customsMonths, input.ym);
  const imports = buildImports(input, months.selected);
  const supply = buildSupply(input);
  const cny = rateOn(input.fx, "CNY", date);
  const usd = rateOn(input.fx, "USD", date);
  const fxLate = !cny || cny.date < lastWeekday(date);

  // late notices, one sentence per source
  const lateRegions = china.filter((r) => r.late);
  const stale = lateRegions.filter((r) => r.date);
  const silent = lateRegions.filter((r) => !r.date);
  const regionNames = (rs: ChinaRegion[]) => joinAnd(rs.map((r) => ({ text: `${r.ko}(${r.cn})`, spoken: r.ko })));
  if (stale.length) {
    const lastDates = [...new Set(stale.map((r) => r.date!))];
    const last =
      lastDates.length === 1
        ? `마지막으로 받은 ${md(lastDates[0])} 값을 보여 드립니다.`
        : `마지막으로 받은 값을 보여 드립니다(${stale.map((r) => `${r.ko} ${md(r.date!)}`).join(", ")}).`;
    alerts.push(`大蒜网에 ${regionNames(stale)}의 ${md(date)} 시세가 올라오지 않아, ${last}`);
  }
  if (silent.length) alerts.push(`${regionNames(silent)}의 시세는 최근 30일 동안 大蒜网에 올라오지 않았습니다.`);
  const atDate = at.find((r) => r.date)?.date ?? null;
  const atLate = at.some((r) => r.late);
  if (atLate) alerts.push(`전국 도매시장 거래가(aT)는 ${md(date)} 자료가 아직 다 들어오지 않아 ${atDate ? `${md(atDate)} 값입니다.` : "보여 드릴 값이 없습니다."}`);
  const kamisDate = kamis.find((r) => r.date)?.date ?? null;
  const kamisLate = kamis.length === 0 || kamis.some((r) => r.late);
  if (kamisLate) alerts.push(`도·소매 조사 가격(KAMIS)은 ${md(lastWeekday(date))} 공시가 늦어 ${kamisDate ? `${md(kamisDate)} 값입니다.` : "보여 드릴 값이 없습니다."}`);
  if (months.late) {
    alerts.push(
      `관세청 수입 통계는 ${ymLabel(months.expected)}분이 아직 확정되지 않아 ${months.shown ? `${ymLabel(months.shown)}분을 보여 드립니다.` : "보여 드릴 달이 없습니다."}`,
    );
  }
  if (fxLate) alerts.push(`환율은 ${md(lastWeekday(date))} 값이 아직 없어 ${cny ? `${md(cny.date)} 값입니다.` : "보여 드릴 값이 없습니다."}`);

  const unread = date === input.latest ? input.supplyNotices.filter((n) => !input.supply.some((r) => r.meeting === n.meeting)).sort((a, b) => (a.meeting < b.meeting ? 1 : -1))[0] : undefined;
  if (unread) alerts.push(`중국 수급표 새 발표(${ymLabel(unread.meeting)})를 아직 읽지 못했습니다.${supply ? " 지난 발표 값을 보여 드립니다." : ""}`);

  const chinaDate = china.reduce<string | null>((m, r) => (r.date && (!m || r.date > m) ? r.date : m), null);
  const freshness: Freshness[] = [
    {
      label: "중국 산지 시세 (大蒜网)",
      value: chinaDate ? `${md(chinaDate)}${lateRegions.length ? ` · ${lateRegions.length}곳은 새 자료 아직 없음` : ""}` : "자료 없음",
      late: lateRegions.length > 0,
    },
    { label: "전국 도매시장 거래가 (aT)", value: atDate ? `${md(atDate)}${atLate ? " · 새 자료 아직 없음" : ""}` : "자료 없음", late: atLate },
    { label: "도·소매 조사 가격 (KAMIS)", value: kamisDate ? `${md(kamisDate)}${kamisLate ? " · 새 자료 아직 없음" : ""}` : "자료 없음", late: kamisLate },
    { label: "수입 통계 (관세청)", value: months.shown ? `${ymLabel(months.shown)}분${months.late ? " · 새 자료 아직 없음" : ""}` : "자료 없음", late: months.late },
    { label: "중국 수급표", value: supply ? `${ymLabel(supply.meetingYm)} 발표${unread ? " · 새 자료 아직 없음" : ""}` : "자료 없음", late: !!unread },
    { label: "환율", value: cny ? `${md(cny.date)}${fxLate ? " · 새 자료 아직 없음" : ""}` : "자료 없음", late: fxLate },
  ];

  return {
    ...base,
    beforeRecord: false,
    alerts,
    freshness,
    kpis: buildKpis(input, { china, at, kamis, months, cny, usd, fxLate, days }),
    china,
    at,
    kamis,
    charts: buildCharts(input, months.options),
    imports: {
      selected: months.selected,
      options: months.options.map((ym) => ({ ym, label: ymLabel(ym) })),
      ...imports,
    },
    supply,
    insight: input.insight
      ? { headline: input.insight.headline, points: input.insight.points, byAi: input.insight.kind === "ai", asOf: `${md(input.insight.data_date)}까지의 자료` }
      : null,
  };
}

function buildChina(input: DashboardInput, days: number): ChinaRegion[] {
  const { date } = input;
  const windowStart = addDays(date, -30);
  const sparkStart = addDays(date, -29);
  return REGIONS.map((region) => {
    const grades = {} as Record<GradeKey, ChinaCell>;
    let regionDate: string | null = null;
    for (const a of input.chinaArticles) {
      if (a.region === region.key && a.price_date <= date && a.price_date >= windowStart && (!regionDate || a.price_date > regionDate)) regionDate = a.price_date;
    }
    for (const g of GRADES) {
      const pts = input.china
        .filter((r) => r.region === region.key && r.grade === g.key && r.price_date <= date)
        .map((r) => ({ date: r.price_date, low: Number(r.low), high: Number(r.high), mid: (Number(r.low) + Number(r.high)) / 2 }))
        .sort((a, b) => (a.date < b.date ? -1 : 1));
      const cur = latestOnOrBefore(pts, date);
      if (!cur || cur.date < windowStart) {
        grades[g.key] = { kind: "none" };
        continue;
      }
      if (!regionDate || cur.date > regionDate) regionDate = cur.date;
      const rate = rateOn(input.fx, "CNY", cur.date);
      const prev = baselineFor(pts, cur.date, days);
      grades[g.key] = {
        kind: "price",
        low: cur.low,
        high: cur.high,
        krwPerKg: rate ? round(cur.mid * JIN_PER_KG * rate.krw) : null,
        change: change(cur.mid, prev?.mid),
        date: cur.date,
        late: cur.date < date,
        spark: pts.filter((p) => p.date >= sparkStart).map((p) => p.mid),
      };
    }
    return { key: region.key, ko: region.ko, cn: region.cn, date: regionDate, late: !regionDate || regionDate < date, grades };
  });
}

function buildAt(input: DashboardInput, days: number): AtRow[] {
  const { date } = input;
  const dayInfo = new Map(input.atDays.map((d) => [d.trade_date, d]));
  const tradedDays = new Set(input.atDaily.map((r) => r.trade_date));
  const complete = (d: string) => !!dayInfo.get(d)?.complete;
  // The reference day counts once it was collected after it ended; until then the last complete trading day is shown as late.
  let shown: string | null = null;
  let late = false;
  if (complete(date)) shown = date;
  else {
    late = true;
    shown = [...tradedDays].filter((d) => d < date && complete(d)).sort().at(-1) ?? null;
  }

  const combos: { item: string; origin: "국산" | "수입" }[] = [...AT_CORE_ROWS];
  const seen = new Set(combos.map((c) => `${c.item}|${c.origin}`));
  const since = addDays(date, -45);
  for (const r of [...input.atDaily].sort((a, b) => a.item_group.localeCompare(b.item_group, "ko") || a.origin_group.localeCompare(b.origin_group, "ko"))) {
    const key = `${r.item_group}|${r.origin_group}`;
    if (r.trade_date >= since && r.trade_date <= date && !seen.has(key)) {
      seen.add(key);
      combos.push({ item: r.item_group, origin: r.origin_group });
    }
  }

  return combos.map(({ item, origin }) => {
    const series = input.atDaily
      .filter((r) => r.item_group === item && r.origin_group === origin && Number(r.volume_kg) > 0 && complete(r.trade_date))
      .map((r) => ({ date: r.trade_date, r, avg: Number(r.value_krw) / Number(r.volume_kg) }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const today = shown ? series.find((p) => p.date === shown) : undefined;
    if (!shown || !today) return { kind: "none" as const, item, origin, date: shown, late };
    const prev = baselineFor(series, shown, days);
    return {
      kind: "trade" as const,
      item,
      origin,
      tons: tons(Number(today.r.volume_kg)),
      avg: round(today.avg),
      min: today.r.min_krw_per_kg == null ? null : round(Number(today.r.min_krw_per_kg)),
      max: today.r.max_krw_per_kg == null ? null : round(Number(today.r.max_krw_per_kg)),
      change: change(today.avg, prev?.avg),
      date: shown,
      late,
    };
  });
}

function kamisName(r: KamisDailyRow): string {
  if (r.item_code === "258") return "깐마늘 (국산)";
  return `피마늘 ${r.row_variety}`.trim();
}

function buildKamis(input: DashboardInput, days: number): KamisRow[] {
  const { date } = input;
  const rows = input.kamis.filter((r) => r.survey_date <= date);
  const shown = rows.reduce<string | null>((m, r) => (!m || r.survey_date > m ? r.survey_date : m), null);
  const late = !shown || shown < lastWeekday(date);
  const keys: { item: string; variety: string; name: string }[] = [];
  for (const r of [...rows].sort((a, b) => a.item_code.localeCompare(b.item_code) || a.row_variety.localeCompare(b.row_variety, "ko"))) {
    // 258 first, then 244's varieties
    if (!keys.some((k) => k.item === r.item_code && k.variety === r.row_variety)) keys.push({ item: r.item_code, variety: r.row_variety, name: kamisName(r) });
  }
  keys.sort((a, b) => (a.item === "258" ? -1 : b.item === "258" ? 1 : a.name.localeCompare(b.name, "ko")));

  const cell = (r: KamisDailyRow | undefined): KamisCell | null =>
    r && r.unit_price != null
      ? { price: round(Number(r.unit_price)), unit: `${r.unit_size == null ? "" : fmt(Number(r.unit_size), Number(r.unit_size) % 1 ? 1 : 0)}${r.unit ?? ""}`, krwPerKg: r.krw_per_kg == null ? null : round(Number(r.krw_per_kg)) }
      : null;

  return keys.map(({ item, variety, name }) => {
    const of = (kind: "wholesale" | "retail") => rows.filter((r) => r.item_code === item && r.row_variety === variety && r.kind === kind);
    const w = of("wholesale").find((r) => r.survey_date === shown);
    const rt = of("retail").find((r) => r.survey_date === shown);
    const series = of("wholesale")
      .filter((r) => r.krw_per_kg != null)
      .map((r) => ({ date: r.survey_date, v: Number(r.krw_per_kg) }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const prev = shown ? baselineFor(series, shown, days) : null;
    return {
      name,
      wholesale: cell(w),
      retail: cell(rt),
      change: w?.krw_per_kg != null ? change(Number(w.krw_per_kg), prev?.v) : null,
      date: shown,
      late,
    };
  });
}

const HS_NAME = Object.fromEntries(HS_CODES.map((h) => [h.code, h.name]));

function importRow(cur: CustomsRow[], prev: CustomsRow[], usdKrw: number | null, label: { country: string; countryName: string; hsCode: string; item: string }): ImportRow {
  const w = cur.reduce((s, r) => s + Number(r.weight_kg), 0);
  const v = cur.reduce((s, r) => s + Number(r.value_usd), 0);
  const pw = prev.reduce((s, r) => s + Number(r.weight_kg), 0);
  const usdPerKg = w > 0 ? v / w : null;
  return {
    ...label,
    tons: Math.round(w / 100) / 10,
    kusd: Math.round(v / 100) / 10,
    usdPerKg,
    krwPerKg: usdPerKg != null && usdKrw != null ? round(usdPerKg * usdKrw) : null,
    yoy: pw > 0 ? change(w, pw) : null,
    noLastYear: pw <= 0,
  };
}

function usdMonthly(input: DashboardInput, ym: string): number | null {
  const r = input.fxMonthly.find((m) => m.currency === "USD" && m.ym === ym);
  return r ? Number(r.krw) : null;
}

function buildImports(input: DashboardInput, ym: string | null) {
  if (!ym) return { countries: [], country: "all", rows: [], total: null, frozenCost: null };
  const lastYear = addMonths(ym, -12);
  const cur = input.imports.filter((r) => r.ym === ym && Number(r.weight_kg) > 0);
  const prev = input.imports.filter((r) => r.ym === lastYear);
  const byCountry = new Map<string, { name: string; weight: number }>();
  for (const r of cur) {
    const c = byCountry.get(r.country_code) ?? { name: r.country_name, weight: 0 };
    c.weight += Number(r.weight_kg);
    byCountry.set(r.country_code, c);
  }
  const countries = [...byCountry.entries()].sort((a, b) => b[1].weight - a[1].weight).map(([code, c]) => ({ code, name: c.name }));
  const country = input.country && byCountry.has(input.country) ? input.country : "all";
  const usd = usdMonthly(input, ym);
  const picked = cur.filter((r) => country === "all" || r.country_code === country);
  const order = new Map(countries.map((c, i) => [c.code, i]));
  const rows = picked
    .sort((a, b) => order.get(a.country_code)! - order.get(b.country_code)! || Number(b.weight_kg) - Number(a.weight_kg))
    .map((r) =>
      importRow(
        [r],
        prev.filter((p) => p.country_code === r.country_code && p.hs_code === r.hs_code),
        usd,
        { country: r.country_code, countryName: r.country_name, hsCode: r.hs_code, item: HS_NAME[r.hs_code] ?? r.hs_code },
      ),
    );
  const total =
    rows.length > 1
      ? importRow(picked, prev.filter((p) => country === "all" || p.country_code === country), usd, { country: "", countryName: "합계", hsCode: "", item: "" })
      : null;
  const frozenCost = country === "all" || country === "CN" ? buildFrozenCost(cur, input.frozenTrades, ym, usd) : null;
  return { countries, country, rows, total, frozenCost };
}

function buildFrozenCost(cur: CustomsRow[], trades: FrozenTradeRow[], ym: string, usdKrw: number | null): FrozenCost | null {
  const frozen = cur.find((r) => r.country_code === "CN" && r.hs_code === HS_FROZEN);
  if (!frozen || usdKrw == null) return null;
  const lots = trades.filter((t) => monthOf(t.trade_date) === ym && t.unit_name?.toLowerCase() === "kg" && Number(t.total_qty) > 0);
  const kg = lots.reduce((s, t) => s + Number(t.total_qty), 0);
  const krw = lots.reduce((s, t) => s + Number(t.total_price), 0);
  return {
    month: `${Number(ym.slice(5, 7))}월`,
    krwPerKg: round((Number(frozen.value_usd) / Number(frozen.weight_kg)) * usdKrw * (1 + FROZEN_DUTY_CN)),
    wholesale: kg > 0 ? { krwPerKg: round(krw / kg), tons: Math.round(kg / 100) / 10 } : null,
  };
}

function buildKpis(
  input: DashboardInput,
  ctx: {
    china: ChinaRegion[];
    at: AtRow[];
    kamis: KamisRow[];
    months: ReturnType<typeof importMonths>;
    cny: { date: string; krw: number } | null;
    usd: { date: string; krw: number } | null;
    fxLate: boolean;
    days: number;
  },
): Kpi[] {
  const { date } = input;
  const asOfDay = (d: string | null, late: boolean) => (d ? `${md(d)}${late ? " · 새 자료 아직 없음" : ""}` : "자료 없음");

  const jx = ctx.china.find((r) => r.key === "jinxiang")?.grades.ybhj;
  const chinaKpi: Kpi =
    jx && jx.kind === "price"
      ? { label: "진샹 일반 혼급 (중국 산지)", value: jx.krwPerKg == null ? null : fmt(jx.krwPerKg), unit: "원/kg", sub: `${fmt(jx.low, 2)}–${fmt(jx.high, 2)}위안/근`, change: jx.change, asOf: asOfDay(jx.date, jx.late), late: jx.late }
      : { label: "진샹 일반 혼급 (중국 산지)", value: null, unit: "원/kg", sub: "최근 30일 시세 없음", change: null, asOf: "자료 없음", late: true };

  const shown = ctx.months.shown;
  const monthAsOf = shown ? `${ymLabel(shown)}${ctx.months.late ? " · 새 자료 아직 없음" : ""}` : "자료 없음";
  const peeled = (ym: string) => input.imports.filter((r) => r.ym === ym && r.country_code === "CN" && r.hs_code === HS_PEELED);
  let peeledKpi: Kpi = { label: "중국산 깐마늘 수입 단가", value: null, unit: "원/kg", sub: "확정된 달이 없습니다", change: null, asOf: monthAsOf, late: ctx.months.late };
  if (shown) {
    const r = importRow(peeled(shown), peeled(addMonths(shown, -12)), usdMonthly(input, shown), { country: "CN", countryName: "중국", hsCode: HS_PEELED, item: "" });
    const prevRows = peeled(addMonths(shown, -12));
    const prevW = prevRows.reduce((s, x) => s + Number(x.weight_kg), 0);
    const prevUsdPerKg = prevW > 0 ? prevRows.reduce((s, x) => s + Number(x.value_usd), 0) / prevW : null;
    peeledKpi = {
      ...peeledKpi,
      value: r.krwPerKg == null ? null : fmt(r.krwPerKg),
      sub: r.usdPerKg == null ? `${ymLabel(shown)} 수입 없음` : `${fmt(r.usdPerKg, 2)}달러/kg · ${fmt(r.tons, 1)}톤 · 전년 같은 달 대비`,
      change: change(r.usdPerKg, prevUsdPerKg),
    };
  }

  const kr = ctx.at.find((r) => r.item === "깐마늘" && r.origin === "국산");
  const atKpi: Kpi =
    kr && kr.kind === "trade"
      ? { label: "국내 도매 깐마늘 · 국산", value: fmt(kr.avg), unit: "원/kg", sub: `거래량 ${fmt(kr.tons, 1)}톤`, change: kr.change, asOf: asOfDay(kr.date, kr.late), late: kr.late }
      : { label: "국내 도매 깐마늘 · 국산", value: null, unit: "원/kg", sub: "이날 거래 없음", change: null, asOf: asOfDay(kr?.date ?? null, kr?.late ?? true), late: kr?.late ?? true };

  const k = ctx.kamis.find((r) => r.name === "깐마늘 (국산)");
  const retailSeries = input.kamis
    .filter((r) => r.item_code === "258" && r.kind === "retail" && r.krw_per_kg != null && r.survey_date <= date)
    .map((r) => ({ date: r.survey_date, v: Number(r.krw_per_kg) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const retailPrev = k?.date ? baselineFor(retailSeries, k.date, ctx.days) : null;
  const kamisKpi: Kpi = {
    label: "국산 깐마늘 소매가 (KAMIS)",
    value: k?.retail?.krwPerKg == null ? null : fmt(k.retail.krwPerKg),
    unit: "원/kg",
    sub: k?.retail ? "전국 소매 평균" : "이날 공시 없음",
    change: k?.retail?.krwPerKg == null ? null : change(k.retail.krwPerKg, retailPrev?.v),
    asOf: asOfDay(k?.date ?? null, k?.late ?? true),
    late: k?.late ?? true,
  };

  let volumeKpi: Kpi = { label: "마늘 수입량 (모든 수출국)", value: null, unit: "톤", sub: "확정된 달이 없습니다", change: null, asOf: monthAsOf, late: ctx.months.late };
  if (shown) {
    const sum = (ym: string, f: "weight_kg" | "value_usd") => input.totals.filter((t) => t.ym === ym).reduce((s, t) => s + Number(t[f]), 0);
    const w = sum(shown, "weight_kg");
    const v = sum(shown, "value_usd");
    const pw = sum(addMonths(shown, -12), "weight_kg");
    volumeKpi = {
      ...volumeKpi,
      label: `${Number(shown.slice(5, 7))}월 마늘 수입량 (모든 수출국)`,
      value: fmt(Math.round(w / 100) / 10, 1),
      sub: w > 0 ? `평균 ${fmt(v / w, 2)}달러/kg · 전년 같은 달 대비` : "이달 수입 없음",
      change: pw > 0 ? change(w, pw) : null,
    };
  }

  const cnySeries = input.fx
    .filter((r) => r.currency === "CNY")
    .map((r) => ({ date: r.rate_date, v: Number(r.krw) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const fxPrev = ctx.cny ? baselineFor(cnySeries, ctx.cny.date, ctx.days) : null;
  const fxKpi: Kpi = {
    label: "원/위안 환율",
    value: ctx.cny ? fmt(ctx.cny.krw, 2) : null,
    unit: "원",
    sub: ctx.usd ? `원/달러 ${fmt(ctx.usd.krw, 1)}원` : "원/달러 자료 없음",
    change: ctx.cny ? change(ctx.cny.krw, fxPrev?.v) : null,
    asOf: asOfDay(ctx.cny?.date ?? null, ctx.fxLate),
    late: ctx.fxLate,
  };

  return [chinaKpi, peeledKpi, atKpi, kamisKpi, volumeKpi, fxKpi];
}

/** `months`: the confirmed months up to the shown one; a month still being collected is not drawn. */
function buildCharts(input: DashboardInput, months: string[]): ChartSeries[] {
  const confirmed = new Set(months);
  const jinxiang = input.jinxiangHistory
    .filter((r) => r.price_date <= input.date)
    .sort((a, b) => (a.price_date < b.price_date ? -1 : 1))
    .flatMap((r) => {
      const rate = rateOn(input.fx, "CNY", r.price_date);
      return rate ? [{ date: r.price_date, value: round(((Number(r.low) + Number(r.high)) / 2) * JIN_PER_KG * rate.krw) }] : [];
    });
  const monthly = (hs: string) => {
    const byMonth = new Map<string, { w: number; v: number }>();
    for (const r of input.chartImports) {
      if (r.hs_code !== hs || r.country_code !== "CN" || !confirmed.has(r.ym)) continue;
      const m = byMonth.get(r.ym) ?? { w: 0, v: 0 };
      m.w += Number(r.weight_kg);
      m.v += Number(r.value_usd);
      byMonth.set(r.ym, m);
    }
    return [...byMonth.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .flatMap(([ym, m]) => {
        const usd = usdMonthly(input, ym);
        return m.w > 0 && usd != null ? [{ date: `${ym}-01`, value: round((m.v / m.w) * usd) }] : [];
      });
  };
  return [
    { title: "중국 진샹 일반 혼급", unit: "원/kg · 일별", monthly: false, points: jinxiang },
    { title: "중국산 깐마늘 수입 단가", unit: "원/kg · 관세청 월별", monthly: true, points: monthly(HS_PEELED) },
    { title: "중국산 냉동 마늘 수입 단가", unit: "원/kg · 관세청 월별", monthly: true, points: monthly(HS_FROZEN) },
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
  const cny = rateOn(input.fx, "CNY", input.date);
  const exportDiff = previous && n(previous.exports) != null && n(r.exports) != null ? n(r.exports)! - n(previous.exports)! : null;
  const price = [n(r.wholesale_price), n(r.wholesale_price_high)].filter((v): v is number => v != null);
  const priceMonth = r.price_month ? `${Number(r.price_month.slice(5, 7))}월` : null;
  return {
    meetingYm: r.meeting,
    meeting: `${ymLabel(r.meeting)} 회의`,
    publishedOn: ymd(r.published_on),
    forecast: r.forecast_year == null ? null : `${r.forecast_year}년 전망`,
    origin: r.source === "auto" ? "원문에서 자동으로 읽음" : `${ymd(kstDay(r.updated_at))} 직접 입력`,
    cells: [
      { label: "재배면적", value: n(r.planted_area) == null ? null : fmt(n(r.planted_area)!), unit: "만 무", sub: n(r.planted_area) == null ? null : `약 ${fmt(n(r.planted_area)! / 15, 1)}만 헥타르 (1무 ≈ 667㎡)` },
      { label: "생산량", value: n(r.production) == null ? null : fmt(n(r.production)!), unit: "만 톤", sub: n(r.yield_per_mu) == null ? null : `1무당 ${fmt(n(r.yield_per_mu)!, 2)}톤 수확` },
      {
        label: "연말 재고",
        value: n(r.closing_stock) == null ? null : fmt(n(r.closing_stock)!),
        unit: "만 톤",
        sub: n(r.opening_stock) == null ? null : "전년 대비",
        change: change(n(r.closing_stock), n(r.opening_stock)),
      },
      {
        label: "수출량",
        value: n(r.exports) == null ? null : fmt(n(r.exports)!),
        unit: "만 톤",
        sub: exportDiff == null ? null : exportDiff === 0 ? "직전 발표와 같음" : `직전 발표보다 ${fmt(Math.abs(exportDiff))}만 톤 ${exportDiff > 0 ? "많음" : "적음"}`,
      },
      {
        label: `전국 도매 평균가${priceMonth ? ` (${priceMonth})` : ""}`,
        value: price.length ? price.map((v) => fmt(v, v % 1 ? 2 : 0)).join("–") : null,
        unit: "위안/kg",
        sub: price.length && cny ? `약 ${price.map((v) => fmt(round(v * cny.krw))).join("–")}원/kg` : null,
      },
    ],
  };
}

function kstDay(ts: string): string {
  return new Date(new Date(ts).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}
