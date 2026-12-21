// The collector: a work queue of fetch jobs, planned on a schedule and worked
// through in lanes that each keep their source's request spacing and daily
// call limits. The `ai` lane reads China supply sheets and writes the morning
// insight, one job a tick because a model may take most of a tick to answer. The Edge Function `collect` runs one tick every two minutes.
//
// Everything here talks to the outside through `Store` and `Http`, so the
// rules can be tested without a database or network.

import { mapAtItems, type AtTradeRow } from "./at.ts";
import { AT_MARKETS, HS_CODES, KAMIS_SERIES, RECORD_START } from "./catalog.ts";
import { COUNTRY_CODES } from "./countries.ts";
import { parseCustomsXml } from "./customs.ts";
import { dataGoKrBody } from "./datagokr.ts";
import { gradePricesForArticle, observationsForArticle, type GradePrice, type ParsedArticle, type PriceObservation, listPageUrl, parseArticle, parseListPage } from "./dasuan.ts";
import { type Currency, ECOS_ITEMS, ECOS_TABLE, parseEcosRows } from "./ecos.ts";
import { type Ai, type AiPart, type AiRequest, DEFAULT_MODELS, GEMINI_DAILY_LIMIT, quotaDay } from "./gemini.ts";
import { INSIGHT_SCHEMA, type InsightRows, type InsightText, buildFacts, checkInsight, fallbackInsight, insightPrompt, usedFacts } from "./insight.ts";
import { type KamisKind, type KamisRow, mapKamisItems } from "./kamis.ts";
import { addDays, addMonths, compact, kstParts, lastDayOfMonth, monthOf, monthRange } from "./kst.ts";
import {
  SHEET_PROMPT,
  SHEET_SCHEMA,
  type Sheet,
  type SupplyNotice,
  type SupplyReportRow,
  checkSheet,
  listUrl,
  parseSupplyList,
  readSheetPost,
  reportFromSheet,
  settleSheet,
  sheetFromAnswer,
} from "./supply_sheet.ts";

// ───────────── types ─────────────

export type LaneName = "datagokr" | "dasuan" | "ecos" | "moa" | "ai";
export type Source = "fx" | "kamis" | "at" | "customs" | "china-list" | "china-article" | "china-reparse" | "supply-list" | "supply-sheet" | "insight";
export type Api = "at-trades" | "kamis-wholesale" | "kamis-retail" | "customs-nitem" | "customs-item" | "ecos" | "dasuan" | "moa";

export type Job = {
  job_key: string;
  source: Source;
  lane: LaneName;
  params: Record<string, unknown>;
  priority: number;
  sort_key: string;
  attempts: number;
};
export type NewJob = Omit<Job, "attempts">;

export type ChinaArticleRow = {
  article_id: number;
  region: string;
  title: string;
  price_date: string;
  published_at: string | null;
  url: string;
  body_text: string;
};
export type GradeRow = {
  price_date: string;
  region: string;
  grade: string;
  low: number;
  high: number;
  article_id: number;
  section: string | null;
  storage: string | null;
  raw_name: string;
  raw_line: string;
};
export type ObservationRow = PriceObservation & { article_id: number; price_date: string; region: string };
export type FxRow = { rate_date: string; currency: Currency; krw: number };
export type CustomsTotalRow = { ym: string; hs_code: string; weight_kg: number; value_usd: number };
export type CustomsImportRow = CustomsTotalRow & { country_code: string; country_name: string };
export type InsightRow = {
  data_date: string;
  kind: "ai" | "fallback";
  headline: string;
  points: InsightText["points"];
  /** Fact key → the line given, for the facts the text quotes. */
  used: Record<string, string>;
  model: string | null;
};
export type MonthCheck = { hs_code: string; total_weight: number; total_value: number; country_weight: number; country_value: number; country_rows: number };

/**
 * Whether the per-country rows add up to the all-country total. 관세청 rounds
 * every figure to whole kg and dollars, so the sum may miss the total by up to
 * half a unit per row (2026-11: China 68,008 + Thailand 1 + Vietnam 2 kg
 * against a 68,010 kg total); a missing exporter shows as a larger gap.
 */
export function addsUp(c: MonthCheck): boolean {
  const slack = 0.5 * (c.country_rows + 1);
  return Math.abs(c.total_weight - c.country_weight) <= slack && Math.abs(c.total_value - c.country_value) <= slack;
}

export interface Store {
  /** Insert jobs. With `refresh`, a job that already exists and is not running is reset to run now. */
  enqueue(jobs: NewJob[], refresh: boolean): Promise<void>;
  claim(lane: LaneName, excludeSources: string[]): Promise<Job | null>;
  complete(job: Job): Promise<void>;
  /** Put a job back with its progress kept in `params`. */
  requeue(job: Job, runAfter: Date): Promise<void>;
  fail(job: Job, error: string, runAfter: Date, final: boolean): Promise<void>;
  /** Add calls to an API's counter for a Korean day and return the new total. */
  bumpUsage(api: Api | `gemini:${string}`, day: string, calls: number): Promise<number>;
  getState<T>(key: string): Promise<T | null>;
  setState(key: string, value: unknown): Promise<void>;
  /** Failed jobs and data gaps that can be retried without making a duplicate job. */
  recoveryJobs(): Promise<NewJob[]>;

  knownArticleIds(ids: number[]): Promise<Set<number>>;
  storedChinaArticles(after: number, limit: number): Promise<ChinaArticleRow[]>;
  /** Own grades replace what is stored; derived grades only fill gaps. */
  saveChinaArticle(article: ChinaArticleRow, own: GradeRow[], derived: GradeRow[], observations: ObservationRow[], reparse?: boolean): Promise<void>;
  replaceAtMarketDay(date: string, market: string, rows: AtTradeRow[]): Promise<void>;
  upsertKamis(rows: KamisRow[]): Promise<void>;
  upsertFx(rows: FxRow[]): Promise<void>;
  upsertCustomsTotals(rows: CustomsTotalRow[]): Promise<void>;
  upsertCustomsImports(rows: CustomsImportRow[]): Promise<void>;
  /** Countries with any garlic import since the month given. */
  knownExporters(sinceYm: string): Promise<string[]>;
  customsCheck(ym: string): Promise<MonthCheck[]>;
  setCustomsMonth(ym: string, confirmed: boolean, note: string | null): Promise<void>;
  latestConfirmedMonth(): Promise<string | null>;

  /** Meetings whose supply sheet is already stored, read or typed in. */
  supplyMeetings(): Promise<Set<string>>;
  noteSupplySheet(notice: SupplyNotice): Promise<void>;
  /** Stores a sheet the collector read; a row that exists stays as it is. */
  addSupplyReport(row: SupplyReportRow): Promise<void>;

  /** Everything the insight is written from, or null before anything was collected. */
  insightRows(): Promise<InsightRows | null>;
  insightFor(dataDate: string): Promise<InsightRow | null>;
  saveInsight(row: InsightRow): Promise<void>;
}

export interface Http {
  get(url: string, timeoutMs?: number): Promise<{ status: number; text: string }>;
  /** A picture's bytes in base64. */
  getImage(url: string): Promise<{ status: number; type: string; base64: string }>;
}

export type CollectorDeps = {
  store: Store;
  http: Http;
  keys: { dataGoKr: string; ecos: string };
  /** Without it (no key set) the insight is the default sentence and pictures stay unread. */
  ai?: Ai | null;
  models?: string[];
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** How long a tick works before it stops starting calls. */
  budgetMs?: number;
  lanes?: LaneName[];
};

export type LaneReport = { done: number; partial: number; failed: number; quota: Api[]; errors: string[] };
export type TickReport = { planned: boolean; lanes: Record<LaneName, LaneReport> };

// ───────────── limits and schedule ─────────────

/** Minimum gap between two requests of a lane. data.go.kr answers 429 to bursts. */
export const LANE_SPACING_MS: Record<LaneName, number> = { datagokr: 1100, dasuan: 3000, ecos: 250, moa: 3000, ai: 3000 };

/** Calls allowed per Korean day; data.go.kr gives 10,000 per API to a development account. */
export const DAILY_LIMITS: Record<Api, number> = {
  "at-trades": 9000,
  "kamis-wholesale": 2000,
  "kamis-retail": 2000,
  "customs-nitem": 9000,
  "customs-item": 2000,
  ecos: 5000,
  dasuan: 20000,
  moa: 200,
};

const API_SOURCES: Record<Api, Source[]> = {
  "at-trades": ["at"],
  "kamis-wholesale": ["kamis"],
  "kamis-retail": ["kamis"],
  "customs-nitem": ["customs"],
  "customs-item": ["customs"],
  ecos: ["fx"],
  dasuan: ["china-list", "china-article"],
  moa: ["supply-list", "supply-sheet"],
};

/** Korean hours at which the day's sources are fetched again. */
export const REFRESH_HOURS = [6, 7, 9, 11, 13, 15, 18, 21, 23];

const PRIORITY = { insight: 5, refresh: 10, customsMonth: 20, customsHistory: 50, history: 100 } as const;
const DEFAULT_BUDGET_MS = 90_000;
/** Time a call may need, spacing included; no new call starts with less left. */
const CALL_RESERVE_MS = 8_000;
const MAX_ATTEMPTS = 6;
/** The recovery view supplies later batches, including legacy installations. */
const BACKFILL_DAYS_PER_PLAN = 14;
/** A recovery tick always gives the latest seven calendar days a chance first. */
const RECENT_RECOVERY_DAYS = 7;

/** The insight waits this long after a refresh begins, so the morning's figures are in. */
const INSIGHT_DELAY_MIN = 20;
const INSIGHT_FROM_HOUR = 7;
const MAX_INSIGHTS_PER_DAY = 2;
/** The ministry sometimes dates a post weeks back, so the first pages are checked, not only the first. */
const SUPPLY_LIST_PAGES = 3;

const TRIES_PER_MODEL = 3;
const AI_RETRY_MS = 5 * 60_000;
/** The function is stopped 150 s after it starts; a model gets 100 s, less when the tick is already late. */
const AI_TIMEOUT_MS = 100_000;
const AI_DEADLINE_MS = 130_000;

const URLS = {
  atTrades: "https://apis.data.go.kr/B552845/katSale/trades",
  kamis: (kind: KamisKind) => `https://apis.data.go.kr/B552845/${kind === "wholesale" ? "periodWholesale" : "periodRetail"}/price`,
  customsByCountry: "https://apis.data.go.kr/1220000/nitemtrade/getNitemtradeList",
  customsTotal: "https://apis.data.go.kr/1220000/Itemtrade/getItemtradeList",
  ecos: "https://ecos.bok.or.kr/api/StatisticSearch",
};

// ───────────── planning ─────────────

type PlanState = {
  seeded?: boolean;
  slot?: string;
  chinaHour?: string;
  customsDay?: string;
  supplyDay?: string;
  insightSlot?: string;
};

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Queue the refresh jobs whose time has come, and the history backfill once. Returns whether anything was queued. */
export async function plan(store: Store, now: Date): Promise<boolean> {
  const { date: today, hour } = kstParts(now);
  const state = (await store.getState<PlanState>("plan")) ?? {};
  const before = JSON.stringify(state);

  const slotHour = [...REFRESH_HOURS].reverse().find((h) => h <= hour);
  const slot = slotHour === undefined ? `${addDays(today, -1)}T23` : `${today}T${pad2(slotHour)}`;
  if (state.slot !== slot) {
    await store.enqueue(refreshJobs(today), true);
    state.slot = slot;

    // Re-plan only failed/incomplete work returned by the database view. This
    // keeps an HTTP 500 from becoming a permanently failed, invisible row.
    const recovery = state.seeded ? await store.recoveryJobs() : [];
    if (recovery.length) await store.enqueue(recovery, true);
  }

  const chinaHour = `${today}T${pad2(hour)}`;
  if (hour >= 6 && state.chinaHour !== chinaHour) {
    await store.enqueue(
      [1, 2].map((page) => ({
        job_key: `china-list:${page}`,
        source: "china-list" as const,
        lane: "dasuan" as const,
        params: { page },
        priority: PRIORITY.refresh,
        sort_key: "",
      })),
      true,
    );
    state.chinaHour = chinaHour;
  }

  if (!state.seeded) {
    await store.enqueue(historyJobs(today), false);
    state.seeded = true;
    state.customsDay = today; // the history jobs cover the recent months already
  }

  if (hour >= 6 && state.customsDay !== today) {
    const latest = await store.latestConfirmedMonth();
    const last = addMonths(monthOf(today), -1);
    const months = [addMonths(last, -1), last].filter((m) => m >= monthOf(RECORD_START) && (!latest || m > latest));
    await store.enqueue(
      months.map((ym) => ({
        job_key: `customs:${ym}:${ym}`,
        source: "customs" as const,
        lane: "datagokr" as const,
        params: { from: ym, to: ym, scope: "known" },
        priority: PRIORITY.customsMonth,
        sort_key: ym,
      })),
      true,
    );
    state.customsDay = today;
  }

  if (hour >= 6 && state.supplyDay !== today) {
    await store.enqueue([{ job_key: "supply-list", source: "supply-list", lane: "moa", params: {}, priority: PRIORITY.refresh, sort_key: "" }], true);
    state.supplyDay = today;
  }

  // Each refresh from 07:00 on may bring figures the stored insight does not have yet.
  const settled = kstParts(new Date(now.getTime() - INSIGHT_DELAY_MIN * 60_000));
  const insightHour = [...REFRESH_HOURS].reverse().find((h) => h >= INSIGHT_FROM_HOUR && h <= settled.hour);
  const insightSlot = insightHour === undefined ? null : `${settled.date}T${pad2(insightHour)}`;
  if (insightSlot && state.insightSlot !== insightSlot) {
    await store.enqueue([{ job_key: "insight", source: "insight", lane: "ai", params: {}, priority: PRIORITY.insight, sort_key: "" }], true);
    state.insightSlot = insightSlot;
  }

  const changed = JSON.stringify(state) !== before;
  if (changed) await store.setState("plan", state);
  return changed;
}

function refreshJobs(today: string): NewJob[] {
  const jobs: NewJob[] = [];
  for (let back = RECENT_RECOVERY_DAYS - 1; back >= 0; back--) {
    const date = addDays(today, -back);
    jobs.push({ job_key: `at:${date}`, source: "at", lane: "datagokr", params: { date }, priority: PRIORITY.refresh, sort_key: date });
  }
  const from = addDays(today, -14); // Keep a survey baseline around holidays and the empty-response guard.
  for (const s of KAMIS_SERIES) {
    jobs.push({
      job_key: `kamis:${s.kind}:${s.item}:recent`,
      source: "kamis",
      lane: "datagokr",
      params: { kind: s.kind, item: s.item, from, to: today },
      priority: PRIORITY.refresh,
      sort_key: "",
    });
  }
  for (const currency of Object.keys(ECOS_ITEMS) as Currency[]) {
    jobs.push({ job_key: `fx:${currency}:recent`, source: "fx", lane: "ecos", params: { currency, from, to: today }, priority: PRIORITY.refresh, sort_key: "" });
  }
  return jobs;
}

function historyJobs(today: string): NewJob[] {
  const jobs: NewJob[] = [];
  for (const currency of Object.keys(ECOS_ITEMS) as Currency[]) {
    jobs.push({ job_key: `fx:${currency}:history`, source: "fx", lane: "ecos", params: { currency, from: RECORD_START, to: today }, priority: PRIORITY.history, sort_key: "" });
  }
  for (const s of KAMIS_SERIES) {
    for (const ym of monthRange(monthOf(RECORD_START), monthOf(today))) {
      const to = lastDayOfMonth(ym) < today ? lastDayOfMonth(ym) : today;
      jobs.push({
        job_key: `kamis:${s.kind}:${s.item}:${ym}`,
        source: "kamis",
        lane: "datagokr",
        params: { kind: s.kind, item: s.item, from: `${ym}-01`, to },
        priority: PRIORITY.history,
        sort_key: ym,
      });
    }
  }
  const end = addDays(RECORD_START, BACKFILL_DAYS_PER_PLAN - 1);
  for (let date = RECORD_START; date <= end && date <= addDays(today, -3); date = addDays(date, 1)) {
    jobs.push({ job_key: `at:${date}`, source: "at", lane: "datagokr", params: { date, backfill: true }, priority: PRIORITY.history, sort_key: date });
  }
  const lastMonth = addMonths(monthOf(today), -1);
  for (let year = Number(RECORD_START.slice(0, 4)); `${year}-01` <= lastMonth; year++) {
    const from = `${year}-01`;
    const to = `${year}-12` < lastMonth ? `${year}-12` : lastMonth;
    jobs.push({
      job_key: `customs:${from}:${to}`,
      source: "customs",
      lane: "datagokr",
      params: { from, to, scope: "all" },
      priority: PRIORITY.customsHistory,
      sort_key: from,
    });
  }
  jobs.push({ job_key: "china-history:1", source: "china-list", lane: "dasuan", params: { page: 1, backfill: true }, priority: PRIORITY.history, sort_key: "9999" });
  return jobs;
}

// ───────────── running ─────────────

class BudgetError extends Error {}

class QuotaError extends Error {
  constructor(readonly api: Api) {
    super(`daily call limit reached for ${api}`);
  }
}

type JobCtx = {
  store: Store;
  keys: CollectorDeps["keys"];
  call(api: Api, url: string): Promise<string>;
  image(url: string): Promise<AiPart>;
  /** Ask the model whose turn it is; `tries` counts the answers that were no use so far. */
  ask(tries: number, req: Pick<AiRequest, "parts" | "schema" | "thinking">): Promise<AskResult>;
  today(): string;
  timeLeft(): number;
};

type AskResult = { kind: "ok"; json: unknown; model: string; tries: number } | { kind: "retry"; tries: number } | { kind: "gave-up" };

/** "later" puts the job back for a few minutes, for a model that is busy. */
type Outcome = "done" | "partial" | "later";
type Handler = (job: Job, ctx: JobCtx) => Promise<Outcome>;

/** One tick: plan, then work every lane until the time budget is spent. */
export async function runTick(deps: CollectorDeps): Promise<TickReport> {
  const started = deps.now();
  const deadline = started + (deps.budgetMs ?? DEFAULT_BUDGET_MS);
  const planned = await plan(deps.store, new Date(deps.now()));
  const lanes = deps.lanes ?? (["datagokr", "dasuan", "ecos", "moa", "ai"] as LaneName[]);
  const reports = await Promise.all(lanes.map((lane) => runLane(lane, deps, started, deadline)));
  return { planned, lanes: Object.fromEntries(lanes.map((l, i) => [l, reports[i]])) as Record<LaneName, LaneReport> };
}

async function runLane(lane: LaneName, deps: CollectorDeps, started: number, deadline: number): Promise<LaneReport> {
  const { store } = deps;
  const report: LaneReport = { done: 0, partial: 0, failed: 0, quota: [], errors: [] };
  const excluded = new Set<Source>();
  const scrub = scrubber(deps.keys);
  let lastCall = -Infinity;

  const today = () => kstParts(new Date(deps.now())).date;
  const models = deps.models?.length ? deps.models : DEFAULT_MODELS;

  const ctx: JobCtx = {
    store,
    keys: deps.keys,
    today,
    timeLeft: () => deadline - deps.now(),
    async image(url) {
      const data = /^data:(image\/[a-z]+);base64,([\s\S]+)$/.exec(url);
      if (data) return { inline_data: { mime_type: data[1], data: data[2] } };
      if ((await store.bumpUsage("moa", today(), 1)) > DAILY_LIMITS.moa) throw new QuotaError("moa");
      const res = await deps.http.getImage(url);
      if (res.status !== 200) throw new Error(`moa answered HTTP ${res.status} for a picture`);
      return { inline_data: { mime_type: res.type, data: res.base64 } };
    },
    async ask(tries, req) {
      for (; deps.ai; tries = (Math.floor(tries / TRIES_PER_MODEL) + 1) * TRIES_PER_MODEL) {
        const model = models[Math.floor(tries / TRIES_PER_MODEL)];
        if (!model) break;
        if ((await store.bumpUsage(`gemini:${model}`, quotaDay(new Date(deps.now())), 1)) > GEMINI_DAILY_LIMIT) continue;
        const timeoutMs = Math.min(AI_TIMEOUT_MS, started + AI_DEADLINE_MS - deps.now());
        const answer = await deps.ai.generate({ ...req, model, timeoutMs });
        if (answer.kind === "unavailable") continue;
        return answer.kind === "ok" ? { ...answer, model, tries } : { kind: "retry", tries: tries + 1 };
      }
      return { kind: "gave-up" };
    },
    async call(api, url) {
      const request = async () => {
        const wait = lastCall + LANE_SPACING_MS[lane] - deps.now();
        if (wait > 0) await deps.sleep(wait);
        if (ctx.timeLeft() < 5_000) throw new BudgetError();
        if ((await store.bumpUsage(api, today(), 1)) > DAILY_LIMITS[api]) throw new QuotaError(api);
        lastCall = deps.now();
        const domestic = api === "at-trades" || api.startsWith("kamis-");
        const limit = domestic ? 63_000 : 20_000;
        const available = ctx.timeLeft() - 3_000; // leave room to persist the cursor
        if (available < 1_000) throw new BudgetError();
        const allowed = Math.min(limit, available);
        try {
          return await deps.http.get(url, allowed);
        } catch (error) {
          if (domestic && error instanceof Error && /timeout|timed out/i.test(error.name + " " + error.message)) {
            // A short tail of a tick must not spend another retry on an otherwise healthy source.
            if (allowed < 30_000 && (deps.budgetMs ?? DEFAULT_BUDGET_MS) >= 35_000) throw new BudgetError();
            throw new Error(api + " timeout after " + Math.round(allowed / 1000) + "s");
          }
          throw error;
        }
      };
      let res = await request();
      // data.go.kr's gateway can answer 502/503/504 before the upstream has
      // finished. One bounded retry avoids marking a healthy source as lost,
      // while the normal job backoff still limits a persistent outage.
      const gateway = (api === "at-trades" || api.startsWith("kamis-")) && [502, 503, 504].includes(res.status);
      if ((res.status === 429 && ctx.timeLeft() > 12_000) || (gateway && ctx.timeLeft() >= 71_000)) {
        await deps.sleep(5_000);
        res = await request();
      }
      if (res.status !== 200) throw new Error(`${api} answered HTTP ${res.status}`);
      return res.text;
    },
  };

  while (ctx.timeLeft() > CALL_RESERVE_MS) {
    const job = await store.claim(lane, [...excluded]);
    if (!job) break;
    try {
      const outcome = await HANDLERS[job.source](job, ctx);
      if (outcome === "done") {
        await store.complete(job);
        report.done++;
      } else {
        await store.requeue(job, new Date(deps.now() + (outcome === "later" ? AI_RETRY_MS : 0)));
        report.partial++;
      }
    } catch (e) {
      if (e instanceof BudgetError) {
        await store.requeue(job, new Date(deps.now()));
        report.partial++;
        break;
      }
      if (e instanceof QuotaError) {
        for (const s of API_SOURCES[e.api]) excluded.add(s);
        if (!report.quota.includes(e.api)) report.quota.push(e.api);
        await store.requeue(job, nextKstMidnight(deps.now()));
        continue;
      }
      const message = scrub(e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, 500);
      const final = job.attempts >= MAX_ATTEMPTS;
      const backoff = Math.min(5 * 60_000 * 2 ** (job.attempts - 1), 6 * 60 * 60_000);
      await store.fail(job, message, new Date(deps.now() + backoff), final);
      report.failed++;
      report.errors.push(`${job.job_key}: ${message}`);
      // Do not fan out an upstream outage across hundreds of historical dates.
      // Other sources still get a turn in this tick.
      if (job.source === "at" || job.source === "kamis") {
        excluded.add(job.source);
        // A slow gateway response leaves too little time for another full domestic call.
        if (ctx.timeLeft() < 35_000) break;
      }
    }
    if (lane === "ai") break;
  }
  return report;
}

function nextKstMidnight(nowMs: number): Date {
  const { date } = kstParts(new Date(nowMs));
  return new Date(`${addDays(date, 1)}T00:00:00+09:00`);
}

function scrubber(keys: CollectorDeps["keys"]) {
  const secrets = [keys.dataGoKr, keys.ecos]
    .filter((s) => s.length >= 4)
    .flatMap((s) => [s, encodeURIComponent(s)])
    .sort((a, b) => b.length - a.length);
  return (text: string) => secrets.reduce((t, s) => t.split(s).join("***"), text);
}

/** data.go.kr query string: the key URL-encoded, the `cond[…::OP]` filter names left as the API documents them. */
function dataGoKrUrl(base: string, key: string, params: Record<string, string | number>): string {
  const q = [`serviceKey=${encodeURIComponent(key)}`];
  for (const [k, v] of Object.entries(params)) q.push(`${k}=${encodeURIComponent(String(v))}`);
  return `${base}?${q.join("&")}`;
}

/** Parse a data.go.kr JSON answer; a gateway error comes back as XML even when JSON was asked for. */
function dataGoKrJson(api: Api, text: string) {
  const t = text.trimStart();
  if (t.startsWith("<")) {
    const code = t.match(/<returnReasonCode>(\d+)<\/returnReasonCode>/)?.[1] ?? t.match(/<resultCode>(\d+)<\/resultCode>/)?.[1];
    if (code === "22") throw new QuotaError(api);
    const msg = t.match(/<returnAuthMsg>([^<]*)<\/returnAuthMsg>/)?.[1] ?? t.match(/<resultMsg>([^<]*)<\/resultMsg>/)?.[1] ?? "unknown";
    throw new Error(`${api} error ${code ?? "?"}: ${msg}`);
  }
  try {
    return dataGoKrBody(JSON.parse(t));
  } catch (e) {
    if (e instanceof Error && /error 22\b/.test(e.message)) throw new QuotaError(api);
    throw e;
  }
}

// ───────────── handlers ─────────────

const HANDLERS: Record<Source, Handler> = {
  async fx(job, ctx) {
    const p = job.params as { currency: Currency; from: string; to: string };
    const url = `${URLS.ecos}/${encodeURIComponent(ctx.keys.ecos)}/json/kr/1/5000/${ECOS_TABLE}/D/${compact(p.from)}/${compact(p.to)}/${ECOS_ITEMS[p.currency]}`;
    const rows = parseEcosRows(JSON.parse(await ctx.call("ecos", url)));
    await ctx.store.upsertFx(rows.map((r) => ({ rate_date: r.date, currency: p.currency, krw: r.krw })));
    return "done";
  },

  async kamis(job, ctx) {
    const p = job.params as { kind: KamisKind; item: string; from: string; to: string; page?: number };
    if (job.job_key.endsWith(":recent") && (p.page ?? 1) === 1 && p.to < ctx.today()) {
      p.to = ctx.today();
      p.from = addDays(p.to, -14);
    }
    for (let page = p.page ?? 1; ; page++) {
      if (ctx.timeLeft() < CALL_RESERVE_MS) return "partial";
      const url = dataGoKrUrl(URLS.kamis(p.kind), ctx.keys.dataGoKr, {
        returnType: "JSON",
        pageNo: page,
        numOfRows: 1000,
        "cond[exmn_ymd::GTE]": compact(p.from),
        "cond[exmn_ymd::LTE]": compact(p.to),
        "cond[item_cd::EQ]": p.item,
      });
      const { total, items } = dataGoKrJson(`kamis-${p.kind}`, await ctx.call(`kamis-${p.kind}`, url));
      if (page === 1 && total === 0 && p.item === "258" && p.to === ctx.today() && p.from <= addDays(ctx.today(), -14)) {
        throw new Error("kamis empty recent survey window");
      }
      if (items.length < 1000 && (page - 1) * 1000 + items.length < total) throw new Error("kamis incomplete page");
      await ctx.store.upsertKamis(mapKamisItems(items, p.kind));
      p.page = page + 1;
      if (items.length < 1000 || page * 1000 >= total) return "done";
    }
  },

  async at(job, ctx) {
    const p = job.params as { date: string; backfill?: boolean; next?: number };
    for (let i = p.next ?? 0; i < AT_MARKETS.length; i++) {
      if (ctx.timeLeft() < CALL_RESERVE_MS) return "partial";
      const market = AT_MARKETS[i].code;
      const items: Record<string, unknown>[] = [];
      for (let page = 1; ; page++) {
        const url = dataGoKrUrl(URLS.atTrades, ctx.keys.dataGoKr, {
          returnType: "json",
          pageNo: page,
          numOfRows: 1000,
          "cond[trd_clcln_ymd::EQ]": p.date,
          "cond[whsl_mrkt_cd::EQ]": market,
          "cond[gds_lclsf_cd::EQ]": "12",
          "cond[gds_mclsf_cd::EQ]": "09",
        });
        const body = dataGoKrJson("at-trades", await ctx.call("at-trades", url));
        items.push(...body.items);
        if (body.items.length < 1000 || page * 1000 >= body.total) {
          if (items.length !== body.total) throw new Error("at-trades incomplete market");
          break;
        }
      }
      await ctx.store.replaceAtMarketDay(p.date, market, mapAtItems(items, p.date, market));
      p.next = i + 1;
    }
    return "done";
  },

  async customs(job, ctx) {
    const p = job.params as {
      from: string;
      to: string;
      scope: "known" | "all";
      phase?: "totals" | "countries" | "verify";
      next?: number;
      found?: number;
      countries?: string[];
      asked?: string[];
    };
    const range = { strtYymm: compact(p.from), endYymm: compact(p.to) };
    p.phase ??= "totals";

    for (;;) {
      if (p.phase === "totals") {
        for (let i = p.next ?? 0; i < HS_CODES.length; i++) {
          if (ctx.timeLeft() < CALL_RESERVE_MS) return "partial";
          const xml = await ctx.call("customs-item", dataGoKrUrl(URLS.customsTotal, ctx.keys.dataGoKr, { ...range, hsSgn: HS_CODES[i].code }));
          const rows = parseCustomsXml(xml).filter((r) => r.hsCode === HS_CODES[i].code);
          await ctx.store.upsertCustomsTotals(rows.map((r) => ({ ym: r.ym, hs_code: r.hsCode, weight_kg: r.weightKg, value_usd: r.valueUsd })));
          p.found = (p.found ?? 0) + rows.length;
          p.next = i + 1;
        }
        // No month of the range is out yet; the planner asks again tomorrow.
        if (!p.found) return "done";
        const known = p.scope === "known" ? await ctx.store.knownExporters(addMonths(p.from, -24)) : [];
        p.countries = known.length ? known : COUNTRY_CODES;
        p.scope = known.length ? "known" : "all";
        p.phase = "countries";
        p.next = 0;
      }

      if (p.phase === "countries") {
        const countries = p.countries ?? COUNTRY_CODES;
        const total = countries.length * HS_CODES.length;
        for (let i = p.next ?? 0; i < total; i++) {
          if (ctx.timeLeft() < CALL_RESERVE_MS) return "partial";
          const country = countries[Math.floor(i / HS_CODES.length)];
          const hs = HS_CODES[i % HS_CODES.length].code;
          const xml = await ctx.call("customs-nitem", dataGoKrUrl(URLS.customsByCountry, ctx.keys.dataGoKr, { ...range, hsSgn: hs, cntyCd: country }));
          const rows = parseCustomsXml(xml).filter((r) => r.hsCode === hs && r.countryCode);
          await ctx.store.upsertCustomsImports(
            rows.map((r) => ({ ym: r.ym, hs_code: r.hsCode, country_code: r.countryCode!, country_name: r.countryName ?? r.countryCode!, weight_kg: r.weightKg, value_usd: r.valueUsd })),
          );
          p.next = i + 1;
        }
        p.asked = [...new Set([...(p.asked ?? []), ...countries])];
        p.phase = "verify";
      }

      // verify
      const short: string[] = [];
      const checked: string[] = [];
      for (const ym of monthRange(p.from, p.to)) {
        const check = await ctx.store.customsCheck(ym);
        if (!check.length) continue;
        checked.push(ym);
        const off = check.filter((c) => !addsUp(c));
        if (off.length) short.push(`${ym}: ${off.map((c) => `${c.hs_code} ${c.country_weight}/${c.total_weight}kg`).join(", ")}`);
      }
      if (short.length && p.scope === "known") {
        // Someone new exported to Korea: ask every other country too.
        p.scope = "all";
        p.countries = COUNTRY_CODES.filter((c) => !(p.asked ?? []).includes(c));
        p.phase = "countries";
        p.next = 0;
        continue;
      }
      for (const ym of checked) {
        const note = short.find((s) => s.startsWith(`${ym}:`)) ?? null;
        await ctx.store.setCustomsMonth(ym, note === null, note);
      }
      return "done";
    }
  },

  async "china-list"(job, ctx) {
    const p = job.params as { page: number; backfill?: boolean; rescan?: boolean };
    const items = parseListPage(await ctx.call("dasuan", listPageUrl(p.page)));
    if (!items.length) {
      if (p.backfill && !p.rescan) return "done"; // past the last page
      throw new Error(`大蒜网 list page ${p.page} had no articles; the page layout may have changed`);
    }
    const tracked = items.filter((i) => i.region && i.priceDate && i.priceDate >= RECORD_START);
    const known = await ctx.store.knownArticleIds(tracked.map((i) => i.id));
    await ctx.store.enqueue(
      tracked
        .filter((i) => !known.has(i.id))
        .map((i) => ({
          job_key: `china-article:${i.id}`,
          source: "china-article" as const,
          lane: "dasuan" as const,
          params: { id: i.id, url: i.url },
          priority: job.priority,
          sort_key: i.priceDate!,
        })),
      !!p.rescan,
    );
    if (p.rescan) {
      const oldest = items.flatMap((i) => i.priceDate ? [i.priceDate] : []).sort()[0];
      if (!oldest) throw new Error("china-list has no dated entries");
      if (oldest < RECORD_START) return "done";
      if (p.page >= 1000) throw new Error("china-list archive limit reached");
      p.page++;
      return "partial";
    }
    if (p.backfill) {
      const oldest = items.map((i) => i.priceDate).filter((d): d is string => !!d).sort()[0];
      if (!oldest || oldest >= RECORD_START) {
        await ctx.store.enqueue(
          [
            {
              job_key: `china-history:${p.page + 1}`,
              source: "china-list",
              lane: "dasuan",
              params: { page: p.page + 1, backfill: true },
              priority: job.priority,
              // after this page's articles, before the older ones the next page lists
              sort_key: oldest ? `${addDays(oldest, -1)}~` : job.sort_key,
            },
          ],
          false,
        );
      }
    }
    return "done";
  },

  async "china-article"(job, ctx) {
    const p = job.params as { id: number; url: string };
    const article = parseArticle(await ctx.call("dasuan", p.url));
    if (!article.lines.length) throw new Error(`大蒜网 article ${p.id} had no body; the page layout may have changed`);
    if (!article.region || !article.priceDate) return "done"; // retitled into something we do not track
    const { own, derived } = gradePricesForArticle(article);
    const observations = observationsForArticle(article);
    const row = (g: GradePrice): GradeRow => ({
      price_date: article.priceDate!,
      region: g.region,
      grade: g.grade,
      low: g.low,
      high: g.high,
      article_id: p.id,
      section: g.section,
      storage: g.storage,
      raw_name: g.rawName,
      raw_line: g.rawLine,
    });
    await ctx.store.saveChinaArticle(
      {
        article_id: p.id,
        region: article.region,
        title: article.title,
        price_date: article.priceDate,
        published_at: article.publishedAt,
        url: p.url,
        body_text: article.lines.join("\n"),
      },
      own.map(row),
      derived.map(row),
      observations.map((o) => ({ ...o, article_id: p.id, price_date: article.priceDate!, region: article.region! })),
    );
    return "done";
  },

  async "china-reparse"(job, ctx) {
    const p = job.params as { after?: number };
    const batch = await ctx.store.storedChinaArticles(p.after ?? 0, 30);
    for (const saved of batch) {
      if (ctx.timeLeft() < CALL_RESERVE_MS) return "partial";
      const article: ParsedArticle = {
        title: saved.title, priceDate: saved.price_date, region: saved.region as ParsedArticle["region"],
        publishedAt: saved.published_at, lines: saved.body_text.split("\n").filter(Boolean),
      };
      const { own, derived } = gradePricesForArticle(article);
      const row = (g: GradePrice): GradeRow => ({
        price_date: saved.price_date, region: g.region, grade: g.grade, low: g.low, high: g.high,
        article_id: saved.article_id, section: g.section, storage: g.storage, raw_name: g.rawName, raw_line: g.rawLine,
      });
      const obs = observationsForArticle(article).map((o) => ({
        ...o, article_id: saved.article_id, price_date: saved.price_date, region: saved.region,
      }));
      await ctx.store.saveChinaArticle(saved, own.map(row), derived.map(row), obs, true);
      p.after = saved.article_id;
    }
    return batch.length < 30 ? "done" : "partial";
  },

  async "supply-list"(_job, ctx) {
    const found = new Map<string, SupplyNotice>();
    for (let page = 0; page < SUPPLY_LIST_PAGES; page++) {
      const html = await ctx.call("moa", listUrl(page));
      if (!html.includes("sj_gztzle")) throw new Error(`supply list page ${page} had no posts; the page layout may have changed`);
      for (const n of parseSupplyList(html)) if (!found.has(n.meeting)) found.set(n.meeting, n);
    }
    const known = await ctx.store.supplyMeetings();
    for (const notice of found.values()) {
      if (known.has(notice.meeting)) continue;
      await ctx.store.noteSupplySheet(notice);
      await ctx.store.enqueue(
        [{ job_key: `supply-sheet:${notice.meeting}`, source: "supply-sheet", lane: "ai", params: { notice }, priority: PRIORITY.refresh, sort_key: notice.meeting }],
        true,
      );
    }
    return "done";
  },

  async "supply-sheet"(job, ctx) {
    const p = job.params as { notice: SupplyNotice; tries?: number; first?: Sheet };
    const post = readSheetPost(await ctx.call("moa", p.notice.url), p.notice.url);
    if (post.table) {
      const problem = checkSheet(post.table);
      if (problem) throw new Error(`supply sheet ${p.notice.meeting}: ${problem}`);
      await ctx.store.addSupplyReport(reportFromSheet(post.table, p.notice));
      return "done";
    }
    if (!post.images.length) throw new Error(`supply sheet ${p.notice.meeting} had neither a table nor a picture`);

    const parts: AiPart[] = [];
    for (const url of post.images) parts.push(await ctx.image(url));
    const answer = await ctx.ask(p.tries ?? 0, { parts: [...parts, { text: SHEET_PROMPT }], schema: SHEET_SCHEMA, thinking: "low" }); // copying a table needs little thought
    // Not read today: the notice stays on the screen and tomorrow's list check queues it again.
    if (answer.kind === "gave-up") return "done";
    if (answer.kind === "retry") {
      p.tries = answer.tries;
      return "later";
    }
    p.tries = answer.tries;
    const sheet = sheetFromAnswer(answer.json);
    if (!sheet || checkSheet(sheet)) {
      p.tries++;
      return "later";
    }
    if (!p.first) {
      p.first = sheet;
      return "partial";
    }
    const settled = settleSheet(p.first, sheet);
    if (!settled) {
      delete p.first;
      p.tries++;
      return "later";
    }
    await ctx.store.addSupplyReport(reportFromSheet(settled, p.notice));
    return "done";
  },

  async insight(job, ctx) {
    const p = job.params as { tries?: number };
    const rows = await ctx.store.insightRows();
    const facts = rows ? buildFacts(rows) : [];
    if (!rows || !facts.length) return "done";

    const today = ctx.today();
    const state = await ctx.store.getState<{ day: string; made: number }>("insight");
    const made = state?.day === today ? state.made : 0;
    const stored = await ctx.store.insightFor(rows.date);
    if (stored?.kind === "ai") {
      const lines = new Map<string, string>(facts.map((f) => [f.key, f.text]));
      if (Object.entries(stored.used).every(([key, text]) => lines.get(key) === text)) return "done";
    }
    if (made >= MAX_INSIGHTS_PER_DAY) return "done";

    // The screen has something to show while the model is asked; a text written today is better than the default sentence.
    if (!made && stored?.kind !== "ai") {
      const text = fallbackInsight(facts);
      if (text) await ctx.store.saveInsight({ data_date: rows.date, kind: "fallback", ...text, used: usedFacts(text, facts), model: null });
    }

    const answer = await ctx.ask(p.tries ?? 0, { parts: [{ text: insightPrompt(rows.date, facts) }], schema: INSIGHT_SCHEMA });
    if (answer.kind === "gave-up") return "done";
    if (answer.kind === "retry") {
      p.tries = answer.tries;
      return "later";
    }
    const text = answer.json as InsightText;
    if (checkInsight(text, facts).length) {
      p.tries = answer.tries + 1;
      return "later";
    }
    await ctx.store.saveInsight({ data_date: rows.date, kind: "ai", headline: text.headline, points: text.points.map(({ change, meaning }) => ({ change, meaning })), used: usedFacts(text, facts), model: answer.model });
    await ctx.store.setState("insight", { day: today, made: made + 1 });
    return "done";
  },
};
