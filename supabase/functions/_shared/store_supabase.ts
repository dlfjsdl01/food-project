// The collector's Store on Supabase, through a service-role client.

import type { SupabaseClient } from "@supabase/supabase-js";

import type { InsightRow, Job, LaneName, NewJob, ObservationRow, Store } from "./collector.ts";
import { latestDataDate, loadInsightRows } from "./insight_source.ts";

function check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

function chunks<T>(rows: T[], size = 500): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

export function supabaseStore(db: SupabaseClient): Store {
  const upsert = async (table: string, rows: object[], onConflict: string) => {
    for (const part of chunks(rows)) check(await db.from(table).upsert(part, { onConflict }), `upsert ${table}`);
  };
  const updateJob = async (job: Job, fields: Record<string, unknown>) => {
    check(
      await db
        .from("collect_jobs")
        .update({ ...fields, params: job.params, locked_until: null, updated_at: new Date().toISOString() })
        .eq("job_key", job.job_key),
      "update collect_jobs",
    );
  };

  return {
    async enqueue(jobs: NewJob[], refresh: boolean) {
      for (const part of chunks(jobs)) check(await db.rpc("enqueue_collect_jobs", { p_jobs: part, p_refresh: refresh }), "enqueue_collect_jobs");
    },
    async claim(lane: LaneName, excludeSources: string[]) {
      const rows = check(await db.rpc("claim_collect_job", { p_lane: lane, p_exclude_sources: excludeSources }), "claim_collect_job") as Job[] | null;
      return rows?.[0] ?? null;
    },
    async complete(job) {
      await updateJob(job, { status: "done", last_error: null, finished_at: new Date().toISOString() });
    },
    async requeue(job, runAfter) {
      await updateJob(job, { status: "pending", attempts: 0, run_after: runAfter.toISOString() });
    },
    async fail(job, error, runAfter, final) {
      await updateJob(job, { status: final ? "failed" : "pending", last_error: error, run_after: runAfter.toISOString() });
    },
    async bumpUsage(api, day, calls) {
      return check(await db.rpc("bump_api_usage", { p_api: api, p_day: day, p_calls: calls }), "bump_api_usage") as number;
    },
    async getState<T>(key: string) {
      const rows = check(await db.from("collector_state").select("value").eq("key", key).limit(1), "read collector_state") as { value: T }[];
      return rows[0]?.value ?? null;
    },
    async setState(key, value) {
      check(await db.from("collector_state").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" }), "write collector_state");
    },
    async recoveryJobs() {
      const rows = check(await db.from("collector_recovery_jobs").select("job_key,source,lane,params,priority,sort_key"), "read collector recovery") as NewJob[];
      return rows;
    },

    async knownArticleIds(ids) {
      if (!ids.length) return new Set();
      const rows = check(await db.from("china_articles").select("article_id").in("article_id", ids), "read china_articles") as { article_id: number }[];
      return new Set(rows.map((r) => Number(r.article_id)));
    },
    async storedChinaArticles(after, limit) {
      return check(
        await db.from("china_articles").select("article_id,region,title,price_date,published_at,url,body_text")
          .gt("article_id", after).order("article_id").limit(limit),
        "read china articles for reparse",
      ) ?? [];
    },
    async saveChinaArticle(article, own, derived, observations: ObservationRow[], reparse = false) {
      check(await db.rpc("save_china_article", {
        p_article: article, p_own: own, p_derived: derived, p_reparse: reparse,
        p_observations: observations.map(({ rawLine, ...row }) => ({ ...row, raw_line: rawLine })),
      }), "save_china_article");
    },
    async replaceAtMarketDay(date, market, rows) {
      check(await db.rpc("replace_at_market_day", { p_date: date, p_market: market, p_rows: rows }), "replace_at_market_day");
    },
    async upsertKamis(rows) {
      await upsert("kamis_prices", rows.map((r) => ({ ...r, price_origin: "api" })), "survey_date,kind,item_code,variety_name,grade_name,market_code");
    },
    async upsertFx(rows) {
      await upsert("fx_rates", rows, "rate_date,currency");
    },
    async upsertCustomsTotals(rows) {
      const now = new Date().toISOString();
      await upsert("customs_totals", rows.map((r) => ({ ...r, fetched_at: now })), "ym,hs_code");
    },
    async upsertCustomsImports(rows) {
      const now = new Date().toISOString();
      await upsert("customs_imports", rows.map((r) => ({ ...r, fetched_at: now })), "ym,hs_code,country_code");
    },
    async knownExporters(sinceYm) {
      const rows = check(await db.rpc("customs_known_exporters", { p_since: sinceYm }), "customs_known_exporters") as unknown as (string | Record<string, string>)[];
      return rows.map((r) => (typeof r === "string" ? r : Object.values(r)[0]));
    },
    async customsCheck(ym) {
      const rows = check(await db.rpc("customs_month_check", { p_ym: ym }), "customs_month_check") as Record<string, string | number>[];
      return rows.map((r) => ({
        hs_code: String(r.hs_code),
        total_weight: Number(r.total_weight),
        total_value: Number(r.total_value),
        country_weight: Number(r.country_weight),
        country_value: Number(r.country_value),
        country_rows: Number(r.country_rows),
      }));
    },
    async setCustomsMonth(ym, confirmed, note) {
      check(
        await db.from("customs_months").upsert({ ym, confirmed, note, checked_at: new Date().toISOString() }, { onConflict: "ym" }),
        "write customs_months",
      );
    },
    async latestConfirmedMonth() {
      const rows = check(
        await db.from("customs_months").select("ym").eq("confirmed", true).order("ym", { ascending: false }).limit(1),
        "read customs_months",
      ) as { ym: string }[];
      return rows[0]?.ym ?? null;
    },

    async supplyMeetings() {
      const rows = check(await db.from("china_supply_reports").select("meeting"), "read china_supply_reports") as { meeting: string }[];
      return new Set(rows.map((r) => r.meeting));
    },
    async noteSupplySheet(n) {
      check(
        await db
          .from("china_supply_notices")
          .upsert({ meeting: n.meeting, published_on: n.publishedOn, source_url: n.url }, { onConflict: "meeting", ignoreDuplicates: true }),
        "write china_supply_notices",
      );
    },
    async addSupplyReport(row) {
      check(await db.from("china_supply_reports").upsert(row, { onConflict: "meeting", ignoreDuplicates: true }), "write china_supply_reports");
    },

    async insightRows() {
      const date = await latestDataDate(db);
      return date ? loadInsightRows(db, date) : null;
    },
    async insightFor(dataDate) {
      const rows = check(await db.from("insights").select("data_date,kind,headline,points,used,model").eq("data_date", dataDate).limit(1), "read insights") as InsightRow[];
      return rows[0] ?? null;
    },
    async saveInsight(row) {
      check(await db.from("insights").upsert({ ...row, made_at: new Date().toISOString() }, { onConflict: "data_date" }), "write insights");
    },
  };
}
