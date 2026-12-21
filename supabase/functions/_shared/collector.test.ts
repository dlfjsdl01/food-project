import { describe, expect, it } from "vitest";

import {
  type ChinaArticleRow,
  type ObservationRow,
  type CustomsImportRow,
  type CustomsTotalRow,
  type GradeRow,
  type InsightRow,
  type Job,
  type LaneName,
  type MonthCheck,
  type NewJob,
  type Store,
  addsUp,
  plan,
  runTick,
} from "./collector.ts";
import type { Ai, AiAnswer, AiRequest } from "./gemini.ts";
import type { InsightRows } from "./insight.ts";
import type { SupplyNotice, SupplyReportRow } from "./supply_sheet.ts";

// ───────────── fakes ─────────────

type StoredJob = Job & { status: "pending" | "running" | "done" | "failed"; run_after: number; locked_until: number; last_error?: string };

class FakeStore implements Store {
  jobs = new Map<string, StoredJob>();
  recovery: NewJob[] = [];
  saved: ChinaArticleRow[] = [];
  observations: ObservationRow[] = [];
  usage = new Map<string, number>();
  state = new Map<string, unknown>();
  articles = new Map<number, { region: string; price_date: string }>();
  grades = new Map<string, GradeRow>();
  marketDays = new Map<string, number>();
  kamis: unknown[] = [];
  fx: unknown[] = [];
  totals = new Map<string, CustomsTotalRow>();
  imports = new Map<string, CustomsImportRow>();
  months = new Map<string, { confirmed: boolean; note: string | null }>();

  supply = new Map<string, SupplyReportRow>();
  notices = new Map<string, SupplyNotice>();
  insights = new Map<string, InsightRow>();
  facts: InsightRows | null = null;

  constructor(public clock: { t: number }) {}

  async supplyMeetings() {
    return new Set(this.supply.keys());
  }
  async noteSupplySheet(n: SupplyNotice) {
    this.notices.set(n.meeting, n);
  }
  async addSupplyReport(row: SupplyReportRow) {
    if (!this.supply.has(row.meeting)) this.supply.set(row.meeting, row);
  }
  async insightRows() {
    return this.facts;
  }
  async insightFor(d: string) {
    return this.insights.get(d) ?? null;
  }
  async saveInsight(row: InsightRow) {
    this.insights.set(row.data_date, structuredClone(row));
  }

  async enqueue(jobs: NewJob[], refresh: boolean) {
    for (const j of jobs) {
      const old = this.jobs.get(j.job_key);
      if (old && (!refresh || old.status === "running")) continue;
      if (old && ["at", "kamis", "china-article", "china-list", "china-reparse"].includes(old.source)
        && (old.status === "pending" || (old.status === "failed" && old.run_after > this.clock.t))) continue;
      this.jobs.set(j.job_key, {
        ...j,
        params: structuredClone(j.params),
        attempts: 0,
        status: "pending",
        run_after: this.clock.t,
        locked_until: 0,
        priority: old ? Math.min(old.priority, j.priority) : j.priority,
      });
    }
  }
  async claim(lane: LaneName, exclude: string[]) {
    const ready = [...this.jobs.values()]
      .filter((j) => j.lane === lane && j.run_after <= this.clock.t && !exclude.includes(j.source))
      .filter((j) => j.status === "pending" || (j.status === "running" && j.locked_until < this.clock.t))
      .sort((a, b) => a.priority - b.priority || (a.sort_key < b.sort_key ? 1 : a.sort_key > b.sort_key ? -1 : 0) || a.run_after - b.run_after);
    const j = ready[0];
    if (!j) return null;
    j.status = "running";
    j.attempts += 1;
    j.locked_until = this.clock.t + 300_000;
    return { ...j, params: structuredClone(j.params) };
  }
  async complete(job: Job) {
    Object.assign(this.jobs.get(job.job_key)!, { status: "done", params: job.params });
  }
  async requeue(job: Job, runAfter: Date) {
    Object.assign(this.jobs.get(job.job_key)!, { status: "pending", params: job.params, attempts: 0, run_after: runAfter.getTime() });
  }
  async fail(job: Job, error: string, runAfter: Date, final: boolean) {
    Object.assign(this.jobs.get(job.job_key)!, {
      status: final ? "failed" : "pending",
      params: job.params,
      last_error: error,
      run_after: runAfter.getTime(),
    });
  }
  async bumpUsage(api: string, day: string, calls: number) {
    const k = `${api}:${day}`;
    const n = (this.usage.get(k) ?? 0) + calls;
    this.usage.set(k, n);
    return n;
  }
  async getState<T>(key: string) {
    return (this.state.get(key) as T) ?? null;
  }
  async setState(key: string, value: unknown) {
    this.state.set(key, structuredClone(value));
  }
  async recoveryJobs() {
    return this.recovery;
  }
  async knownArticleIds(ids: number[]) {
    return new Set(ids.filter((id) => this.articles.has(id)));
  }
  async storedChinaArticles(after: number, limit: number) {
    return this.saved.filter((r) => r.article_id > after).slice(0, limit);
  }
  async saveChinaArticle(a: { article_id: number; region: string; price_date: string }, own: GradeRow[], derived: GradeRow[], observations: ObservationRow[]) {
    this.observations.push(...observations);
    this.articles.set(a.article_id, a);
    for (const g of own) this.grades.set(`${g.price_date}|${g.region}|${g.grade}`, g);
    for (const g of derived) {
      const k = `${g.price_date}|${g.region}|${g.grade}`;
      if (!this.grades.has(k)) this.grades.set(k, g);
    }
  }
  async replaceAtMarketDay(date: string, market: string, rows: unknown[]) {
    this.marketDays.set(`${date}|${market}`, rows.length);
  }
  async upsertKamis(rows: unknown[]) {
    this.kamis.push(...rows);
  }
  async upsertFx(rows: unknown[]) {
    this.fx.push(...rows);
  }
  async upsertCustomsTotals(rows: CustomsTotalRow[]) {
    for (const r of rows) this.totals.set(`${r.ym}|${r.hs_code}`, r);
  }
  async upsertCustomsImports(rows: CustomsImportRow[]) {
    for (const r of rows) this.imports.set(`${r.ym}|${r.hs_code}|${r.country_code}`, r);
  }
  async knownExporters(sinceYm: string) {
    return [...new Set([...this.imports.values()].filter((r) => r.ym >= sinceYm).map((r) => r.country_code))];
  }
  async customsCheck(ym: string): Promise<MonthCheck[]> {
    return [...this.totals.values()]
      .filter((t) => t.ym === ym)
      .map((t) => {
        const rows = [...this.imports.values()].filter((i) => i.ym === ym && i.hs_code === t.hs_code);
        return {
          hs_code: t.hs_code,
          total_weight: t.weight_kg,
          total_value: t.value_usd,
          country_weight: rows.reduce((s, r) => s + r.weight_kg, 0),
          country_value: rows.reduce((s, r) => s + r.value_usd, 0),
          country_rows: rows.length,
        };
      });
  }
  async setCustomsMonth(ym: string, confirmed: boolean, note: string | null) {
    this.months.set(ym, { confirmed, note });
  }
  async latestConfirmedMonth() {
    const ms = [...this.months.entries()].filter(([, v]) => v.confirmed).map(([k]) => k).sort();
    return ms.at(-1) ?? null;
  }
}

type Route = (url: URL) => { status: number; text: string } | undefined;

function fakeHttp(clock: { t: number }, routes: Route[]) {
  const calls: { url: URL; at: number }[] = [];
  return {
    calls,
    async getImage(raw: string) {
      calls.push({ url: new URL(raw), at: clock.t });
      return { status: 200, type: "image/png", base64: "cGlj" };
    },
    async get(raw: string) {
      const url = new URL(raw);
      calls.push({ url, at: clock.t });
      clock.t += 200; // every request takes a little time
      for (const r of routes) {
        const res = r(url);
        if (res) return res;
      }
      return { status: 404, text: "" };
    },
  };
}

function deps(store: FakeStore, http: ReturnType<typeof fakeHttp>, clock: { t: number }, extra: { budgetMs?: number; lanes?: LaneName[] } = {}) {
  return {
    store,
    http,
    keys: { dataGoKr: "dg+key/=", ecos: "ecos-key" },
    now: () => clock.t,
    sleep: async (ms: number) => {
      clock.t += ms;
    },
    ...extra,
  };
}

const KST_0930_DEC18 = Date.parse("2026-12-18T00:30:00Z");

const dg = (items: unknown[], total = items.length) =>
  JSON.stringify({ response: { header: { resultCode: "0", resultMsg: "NORMAL SERVICE" }, body: { totalCount: total, items: items.length ? { item: items } : "" } } });

const garlicRow = (market: string) => ({
  whsl_mrkt_cd: market, gds_sclsf_cd: "42", gds_sclsf_nm: "깐마늘 대서", plor_cd: "635000",
  unit_qty: "20", unit_nm: "kg", unit_tot_qty: "200", totprc: "1700000", avgprc: "170000", lwprc: "160000", hgprc: "180000",
});

function seedOnly(store: FakeStore, jobs: NewJob[]) {
  return store.enqueue(jobs, false);
}

// ───────────── planning ─────────────

describe("plan", () => {
  it("queues the history from 2024-01-01 once, and each refresh slot's recent days", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await plan(store, new Date(clock.t));

    const keys = [...store.jobs.keys()];
    expect(keys).toContain("at:2024-01-01");
    expect(store.jobs.get("at:2024-01-01")).toMatchObject({ priority: 100, params: { date: "2024-01-01", backfill: true } });
    // the latest seven days are refreshed, not backfilled
    expect(store.jobs.get("at:2026-12-18")).toMatchObject({ priority: 10, params: { date: "2026-12-18" } });
    expect(store.jobs.get("at:2026-12-12")).toMatchObject({ priority: 10, params: { date: "2026-12-12" } });
    expect(store.jobs.has("at:2026-12-11")).toBe(false);
    expect(store.jobs.get("at:2026-12-16")!.params).not.toHaveProperty("backfill");
    expect(store.jobs.get("kamis:wholesale:258:recent")!.params).toEqual({ kind: "wholesale", item: "258", from: "2026-12-04", to: "2026-12-18" });
    expect(store.jobs.get("kamis:retail:258:2024-01")!.params).toEqual({ kind: "retail", item: "258", from: "2024-01-01", to: "2024-01-31" });
    expect(store.jobs.get("fx:CNY:history")!.params).toEqual({ currency: "CNY", from: "2024-01-01", to: "2026-12-18" });
    expect(keys).toEqual(expect.arrayContaining(["customs:2024-01:2024-12", "customs:2025-01:2025-12", "customs:2026-01:2026-11"]));
    expect(store.jobs.get("china-history:1")!.params).toEqual({ page: 1, backfill: true });
    expect(keys).toEqual(expect.arrayContaining(["china-list:1", "china-list:2"]));

    // a finished refresh is not redone within the same slot…
    store.jobs.get("at:2026-12-18")!.status = "done";
    store.jobs.get("china-history:1")!.status = "done";
    clock.t += 20 * 60_000; // 09:50
    await plan(store, new Date(clock.t));
    expect(store.jobs.get("at:2026-12-18")!.status).toBe("done");

    // …but the next slot queues it again, and the history is never queued twice
    clock.t = Date.parse("2026-12-18T02:00:00Z"); // 11:00 KST
    await plan(store, new Date(clock.t));
    expect(store.jobs.get("at:2026-12-18")!.status).toBe("pending");
    expect(store.jobs.get("china-history:1")!.status).toBe("done");
  });

  it("checks the customs months that may have come out since, once a day", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-17", supplyDay: "2026-12-18", insightSlot: "2026-12-18T09" });
    store.months.set("2026-10", { confirmed: true, note: null });
    await plan(store, new Date(clock.t));
    expect([...store.jobs.keys()]).toEqual(["customs:2026-11:2026-11"]);
    expect(store.jobs.get("customs:2026-11:2026-11")!.params).toEqual({ from: "2026-11", to: "2026-11", scope: "known" });
    store.jobs.clear();
    await plan(store, new Date(clock.t + 60_000));
    expect(store.jobs.size).toBe(0);
  });
});

// ───────────── data.go.kr lane ─────────────

describe("data.go.kr lane", () => {
  it("spaces calls at least 1.1 s apart and stops at the day's call limit", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [
      { job_key: "at:2026-12-17", source: "at", lane: "datagokr", params: { date: "2026-12-17" }, priority: 10, sort_key: "2026-12-17" },
    ]);
    store.usage.set("at-trades:2026-12-18", 8990);
    const http = fakeHttp(clock, [(u) => (u.pathname.endsWith("/katSale/trades") ? { status: 200, text: dg([garlicRow(u.searchParams.get("cond[whsl_mrkt_cd::EQ]")!)]) } : undefined)]);

    const report = await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));

    expect(http.calls).toHaveLength(10);
    for (let i = 1; i < http.calls.length; i++) expect(http.calls[i].at - http.calls[i - 1].at).toBeGreaterThanOrEqual(1100);
    expect(report.lanes.datagokr.quota).toEqual(["at-trades"]);
    // progress is kept and the job waits for the next Korean day
    const job = store.jobs.get("at:2026-12-17")!;
    expect(job).toMatchObject({ status: "pending", params: { date: "2026-12-17", next: 10 } });
    expect(job.run_after).toBe(Date.parse("2026-12-18T15:00:00Z"));
    expect(store.marketDays.get("2026-12-17|110001")).toBe(1);
  });

  it("sends the service key encoded, keeps the filter brackets as they are, and asks only for garlic", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [{ job_key: "at:2025-03-02", source: "at", lane: "datagokr", params: { date: "2025-03-02", backfill: true }, priority: 100, sort_key: "2025-03-02" }]);
    const raw: string[] = [];
    const http = fakeHttp(clock, [(u) => {
      const market = u.searchParams.get("cond[whsl_mrkt_cd::EQ]")!;
      return { status: 200, text: dg(market === "110001" ? [] : [garlicRow(market)]) };
    }]);
    const get = http.get;
    http.get = async (url: string) => {
      raw.push(url);
      return get(url);
    };

    await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));

    // The market set, not the first market alone, determines completion.
    expect(raw).toHaveLength(32);
    expect(store.marketDays.get("2025-03-02|110001")).toBe(0);
    expect([...store.marketDays.values()].filter(Boolean)).toHaveLength(31);
    expect(raw[0]).toContain("serviceKey=dg%2Bkey%2F%3D");
    expect(raw[0]).toContain("cond[trd_clcln_ymd::EQ]=2025-03-02");
    expect(raw[0]).toContain("cond[gds_lclsf_cd::EQ]=12");
    expect(raw[0]).toContain("cond[gds_mclsf_cd::EQ]=09");
    expect(store.jobs.get("at:2025-03-02")!.status).toBe("done");
  });

  it("resumes a market-day from the market where the time budget ran out", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [{ job_key: "at:2026-12-17", source: "at", lane: "datagokr", params: { date: "2026-12-17" }, priority: 10, sort_key: "2026-12-17" }]);
    const http = fakeHttp(clock, [(u) => (u.pathname.endsWith("/katSale/trades") ? { status: 200, text: dg([garlicRow("x")]) } : undefined)]);

    await runTick(deps(store, http, clock, { lanes: ["datagokr"], budgetMs: 20_000 }));
    const first = http.calls.length;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(32);
    expect(store.jobs.get("at:2026-12-17")).toMatchObject({ status: "pending", params: { next: first } });

    clock.t += 120_000;
    await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));
    expect(http.calls).toHaveLength(32);
    const markets = http.calls.map((c) => c.url.searchParams.get("cond[whsl_mrkt_cd::EQ]"));
    expect(new Set(markets).size).toBe(32);
    expect(store.jobs.get("at:2026-12-17")!.status).toBe("done");
  });

  it("retries a failing job later and never stores the service key in the error", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [{ job_key: "kamis:retail:258:recent", source: "kamis", lane: "datagokr", params: { kind: "retail", item: "258", from: "2026-12-04", to: "2026-12-18" }, priority: 10, sort_key: "" }]);
    const http = fakeHttp(clock, []);
    http.get = async (url: string) => {
      throw new TypeError(`error sending request for url (${url})`);
    };

    await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));

    const job = store.jobs.get("kamis:retail:258:recent")!;
    expect(job.status).toBe("pending");
    expect(job.run_after).toBeGreaterThan(clock.t);
    expect(job.last_error).toContain("error sending request");
    expect(job.last_error).not.toContain("dg+key");
    expect(job.last_error).not.toContain("dg%2Bkey");
  });

  it("stops an HTTP 500 job after six attempts without writing a response", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [{ job_key: "kamis:retail:258:recent", source: "kamis", lane: "datagokr", params: { kind: "retail", item: "258", from: "2026-12-04", to: "2026-12-18" }, priority: 10, sort_key: "" }]);
    const http = fakeHttp(clock, [() => ({ status: 500, text: "temporary gateway failure" })]);
    for (let i = 0; i < 6; i++) {
      await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));
      const job = store.jobs.get("kamis:retail:258:recent")!;
      if (job.status === "failed") break;
      clock.t = job.run_after + 1;
    }
    expect(store.jobs.get("kamis:retail:258:recent")).toMatchObject({ status: "failed", attempts: 6 });
    expect(store.kamis).toHaveLength(0);
  });

  it("retries a gateway timeout once, then leaves the job for bounded backoff", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [{ job_key: "kamis:retail:258:recent", source: "kamis", lane: "datagokr", params: { kind: "retail", item: "258", from: "2026-12-12", to: "2026-12-18" }, priority: 10, sort_key: "" }]);
    const http = fakeHttp(clock, [() => ({ status: 504, text: "gateway timeout" })]);

    await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));

    expect(http.calls).toHaveLength(2);
    expect(store.jobs.get("kamis:retail:258:recent")).toMatchObject({ status: "pending", attempts: 1 });
    expect(store.jobs.get("kamis:retail:258:recent")!.last_error).toContain("HTTP 504");
  });

  it("preserves a slow 504 as a failure without retrying at the tail of a tick", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [{ job_key: "kamis:retail:258:recent", source: "kamis", lane: "datagokr", params: { kind: "retail", item: "258", from: "2026-12-12", to: "2026-12-18" }, priority: 10, sort_key: "" }]);
    const http = fakeHttp(clock, [() => { clock.t += 60_000; return { status: 504, text: "gateway timeout" }; }]);

    const report = await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));

    expect(report.lanes.datagokr.failed).toBe(1);
    expect(http.calls).toHaveLength(1);
    expect(store.jobs.get("kamis:retail:258:recent")).toMatchObject({ status: "pending", attempts: 1 });
    expect(store.jobs.get("kamis:retail:258:recent")!.last_error).toContain("HTTP 504");
  });

  it("preserves a waiting retry across a refresh slot and revives a due historical job", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    const past: NewJob = { job_key: "at:2025-04-12", source: "at", lane: "datagokr", params: { date: "2025-04-12", next: 7 }, priority: 30, sort_key: "2025-04-12" };
    await store.enqueue([past], false);
    await plan(store, new Date(clock.t));
    const until = clock.t + 3 * 3600_000;
    Object.assign(store.jobs.get("at:2026-12-18")!, { attempts: 4, run_after: until });
    Object.assign(store.jobs.get(past.job_key)!, { attempts: 6, status: "failed", run_after: clock.t });
    store.recovery = [past];
    clock.t += 2 * 3600_000;
    await plan(store, new Date(clock.t));
    expect(store.jobs.get("at:2026-12-18")).toMatchObject({ attempts: 4, run_after: until });
    expect(store.jobs.get(past.job_key)).toMatchObject({ attempts: 0, params: { next: 7 }, status: "pending" });
  });

  it("does not start another aT date on an incomplete response or record the market as closed", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, ["2026-02-15", "2026-02-19"].map((date) => ({
      job_key: "at:" + date, source: "at", lane: "datagokr", params: { date }, priority: 30, sort_key: date,
    })));
    const http = fakeHttp(clock, [() => ({ status: 200, text: dg([], 1) })]);
    await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));
    expect(http.calls).toHaveLength(1);
    expect(store.marketDays.size).toBe(0);
    expect(store.jobs.get("at:2026-02-19")?.last_error).toContain("incomplete");
  });

  it("resumes parsing stored China rows from the cursor without requesting the source", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    store.saved = [1, 2].map((article_id) => ({
      region: "laiwu", article_id, price_date: "2026-12-17", published_at: null, title: "莱芜", url: "",
      body_text: "莱芜羊里：\n库内：\n6.0cm：2.50元/斤左右。",
    }));
    await seedOnly(store, [{ job_key: "china-reparse:v1", source: "china-reparse", lane: "dasuan", params: { after: 1 }, priority: 40, sort_key: "" }]);
    const http = fakeHttp(clock, []);
    await runTick(deps(store, http, clock, { lanes: ["dasuan"] }));
    expect(http.calls).toHaveLength(0);
    expect(store.observations).toEqual([expect.objectContaining({ article_id: 2, kind: "diameter", section: "莱芜羊里", storage: "库内", low: 2.5, approximate: true })]);
    expect(store.grades.size).toBe(0);
  });
});

// ───────────── customs ─────────────

const customsXml = (items: { ym: string; hs: string; cn?: string; w: number; v: number }[]) =>
  `<response><header><resultCode>00</resultCode><resultMsg>정상서비스.</resultMsg></header><body><items>${items
    .map((i) => `<item><hsCd>${i.hs}</hsCd><hsCode>${i.hs}</hsCode><impDlr>${i.v}</impDlr><impWgt>${i.w}</impWgt>${i.cn ? `<statCd>${i.cn}</statCd><statCdCntnKor1>${i.cn}</statCdCntnKor1>` : ""}<year>${i.ym.replace("-", ".")}</year></item>`)
    .join("")}</items></body></response>`;

describe("customs months", () => {
  it("asks the usual exporters first, sweeps every country when the sum falls short, then confirms", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    store.imports.set("2026-10|0703201000|CN", { ym: "2026-10", hs_code: "0703201000", country_code: "CN", country_name: "중국", weight_kg: 1, value_usd: 1 });
    await seedOnly(store, [{ job_key: "customs:2026-11:2026-11", source: "customs", lane: "datagokr", params: { from: "2026-11", to: "2026-11", scope: "known" }, priority: 20, sort_key: "2026-11" }]);
    // 2026-11: 깐마늘 came from China (42,800 kg) and Vietnam (1,000 kg)
    const http = fakeHttp(clock, [
      (u) =>
        u.pathname.endsWith("/Itemtrade/getItemtradeList")
          ? { status: 200, text: customsXml(u.searchParams.get("hsSgn") === "0703201000" ? [{ ym: "2026-11", hs: "0703201000", w: 43800, v: 71375 }] : []) }
          : undefined,
      (u) => {
        if (!u.pathname.endsWith("/nitemtrade/getNitemtradeList")) return undefined;
        const c = u.searchParams.get("cntyCd");
        const hs = u.searchParams.get("hsSgn");
        if (hs !== "0703201000") return { status: 200, text: customsXml([]) };
        if (c === "CN") return { status: 200, text: customsXml([{ ym: "2026-11", hs, cn: "CN", w: 42800, v: 69375 }]) };
        if (c === "VN") return { status: 200, text: customsXml([{ ym: "2026-11", hs, cn: "VN", w: 1000, v: 2000 }]) };
        return { status: 200, text: customsXml([]) };
      },
    ]);

    for (let i = 0; i < 40 && store.jobs.get("customs:2026-11:2026-11")!.status !== "done"; i++) {
      await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));
      clock.t += 120_000;
    }

    expect(store.months.get("2026-11")).toEqual({ confirmed: true, note: null });
    expect(store.totals.get("2026-11|0703201000")).toMatchObject({ weight_kg: 43800, value_usd: 71375 });
    expect(store.imports.get("2026-11|0703201000|VN")).toMatchObject({ weight_kg: 1000 });
    const countryCalls = http.calls.filter((c) => c.url.pathname.endsWith("/nitemtrade/getNitemtradeList"));
    // China first (6 codes), then the other 248 countries × 6 codes
    expect(countryCalls.slice(0, 6).every((c) => c.url.searchParams.get("cntyCd") === "CN")).toBe(true);
    expect(countryCalls.length).toBe(6 + 248 * 6);
  });

  it("confirms a month whose country rows miss the total only by the source's rounding", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    // last month's exporters are known, so only they are asked
    for (const c of ["CN", "TH", "VN"]) store.imports.set(`2026-10|0703209000|${c}`, { ym: "2026-10", hs_code: "0703209000", country_code: c, country_name: c, weight_kg: 1, value_usd: 1 });
    await seedOnly(store, [{ job_key: "customs:2026-11:2026-11", source: "customs", lane: "datagokr", params: { from: "2026-11", to: "2026-11", scope: "known" }, priority: 20, sort_key: "2026-11" }]);
    // the 2026-11 figures as 관세청 published them: the countries add up to 68,011 kg against 68,010 kg
    const rows: Record<string, { w: number; v: number }> = { CN: { w: 68008, v: 64354 }, TH: { w: 1, v: 1 }, VN: { w: 2, v: 19 } };
    const http = fakeHttp(clock, [
      (u) =>
        u.pathname.endsWith("/Itemtrade/getItemtradeList")
          ? { status: 200, text: customsXml(u.searchParams.get("hsSgn") === "0703209000" ? [{ ym: "2026-11", hs: "0703209000", w: 68010, v: 64374 }] : []) }
          : undefined,
      (u) => {
        if (!u.pathname.endsWith("/nitemtrade/getNitemtradeList")) return undefined;
        const c = u.searchParams.get("cntyCd")!;
        const hs = u.searchParams.get("hsSgn");
        return { status: 200, text: customsXml(hs === "0703209000" && rows[c] ? [{ ym: "2026-11", hs, cn: c, w: rows[c].w, v: rows[c].v }] : []) };
      },
    ]);
    for (let i = 0; i < 10 && store.jobs.get("customs:2026-11:2026-11")!.status !== "done"; i++) {
      await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));
      clock.t += 120_000;
    }
    expect(store.months.get("2026-11")).toEqual({ confirmed: true, note: null });
    // no sweep of every country
    expect(http.calls.filter((c) => c.url.pathname.endsWith("/nitemtrade/getNitemtradeList"))).toHaveLength(3 * 6);
    // a missing exporter is still a gap: 100 kg short
    expect(addsUp({ hs_code: "0703209000", total_weight: 68110, total_value: 64374, country_weight: 68011, country_value: 64374, country_rows: 3 })).toBe(false);
  });

  it("leaves a month unconfirmed while the all-country total is not out yet", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [{ job_key: "customs:2026-11:2026-11", source: "customs", lane: "datagokr", params: { from: "2026-11", to: "2026-11", scope: "known" }, priority: 20, sort_key: "2026-11" }]);
    const http = fakeHttp(clock, [(u) => (u.pathname.includes("trade") ? { status: 200, text: customsXml([]) } : undefined)]);
    await runTick(deps(store, http, clock, { lanes: ["datagokr"] }));
    expect(http.calls).toHaveLength(6);
    expect(store.months.has("2026-11")).toBe(false);
    expect(store.jobs.get("customs:2026-11:2026-11")!.status).toBe("done");
  });
});

// ───────────── 大蒜网 ─────────────

const listHtml = (items: { id: number; title: string }[]) =>
  items.map((i) => `<h2><a href="https://www.cndasuan.com/news/baoxian/articles_${i.id}.html" target="_blank" title="${i.title}">${i.title}</a></h2>`).join("\n");

const articleHtml = (title: string, body: string) =>
  `<h1>${title}</h1><time datetime="2026-12-17 08:01:00">x</time><article class="garlic-content">${body}</article>`;

describe("大蒜网 lane", () => {
  it("walks the list back to 2024-01-01 and queues only the tracked regions' articles", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [{ job_key: "china-history:1", source: "china-list", lane: "dasuan", params: { page: 1, backfill: true }, priority: 100, sort_key: "9999" }]);
    store.articles.set(200, { region: "jinxiang", price_date: "2024-01-02" });
    const pages: Record<string, string> = {
      "/news/baoxian/index.html": listHtml([
        { id: 300, title: "2024年1月3日金乡大蒜最新价格" },
        { id: 299, title: "2024年1月3日聊城大蒜最新价格" },
        { id: 298, title: "2024年1月3日永年蒜薹最新价格" },
      ]),
      "/news/baoxian/index_2.html": listHtml([
        { id: 200, title: "2024年1月2日金乡大蒜最新价格" },
        { id: 100, title: "2023年12月31日金乡大蒜最新价格" },
      ]),
    };
    const http = fakeHttp(clock, [(u) => (pages[u.pathname] ? { status: 200, text: pages[u.pathname] } : { status: 200, text: articleHtml("2024年1月3日金乡大蒜最新价格", "<p>金乡：</p><p>一般混级：1.58-1.68元/斤。</p>") })]);

    await runTick(deps(store, http, clock, { lanes: ["dasuan"] }));

    const paths = http.calls.map((c) => c.url.pathname);
    expect(paths).toEqual(["/news/baoxian/index.html", "/news/baoxian/articles_300.html", "/news/baoxian/index_2.html"]);
    for (let i = 1; i < http.calls.length; i++) expect(http.calls[i].at - http.calls[i - 1].at).toBeGreaterThanOrEqual(3000);
    expect(store.jobs.has("china-article:299")).toBe(false);
    expect(store.jobs.has("china-article:200")).toBe(false); // already stored
    expect(store.jobs.has("china-article:100")).toBe(false); // before the record start
    expect(store.jobs.has("china-history:3")).toBe(false); // the walk ends here
    expect(store.grades.get("2024-01-03|jinxiang|ybhj")).toMatchObject({ low: 1.58, high: 1.68, article_id: 300 });
  });

  it("keeps a market's own article over the copy found in 金乡's article", async () => {
    const clock = { t: KST_0930_DEC18 };
    const store = new FakeStore(clock);
    await store.setState("plan", { seeded: true, slot: "2026-12-18T09", chinaHour: "2026-12-18T09", customsDay: "2026-12-18" });
    await seedOnly(store, [
      { job_key: "china-article:2", source: "china-article", lane: "dasuan", params: { id: 2, url: "https://www.cndasuan.com/news/baoxian/articles_2.html" }, priority: 10, sort_key: "2026-12-17" },
      { job_key: "china-article:1", source: "china-article", lane: "dasuan", params: { id: 1, url: "https://www.cndasuan.com/news/baoxian/articles_1.html" }, priority: 10, sort_key: "2026-12-16" },
    ]);
    const http = fakeHttp(clock, [
      (u) =>
        u.pathname.endsWith("articles_2.html")
          ? { status: 200, text: articleHtml("2026年12月17日金乡鱼山大蒜最新价格", "<p>金乡鱼山：</p><p>一般混级：1.60-1.70元/斤。</p>") }
          : { status: 200, text: articleHtml("2026年12月17日金乡大蒜最新价格", "<p>金乡：</p><p>一般混级：1.58-1.68元/斤。</p><p>金乡鱼山：</p><p>一般混级：1.50-1.55元/斤。</p>") },
    ]);
    await runTick(deps(store, http, clock, { lanes: ["dasuan"] }));
    expect(store.grades.get("2026-12-17|jinxiang|ybhj")).toMatchObject({ low: 1.58, article_id: 1 });
    expect(store.grades.get("2026-12-17|jinxiang_yushan|ybhj")).toMatchObject({ low: 1.6, article_id: 2 });
  });
});

// ───────────── AI lane ─────────────

/** A model that answers from a script and records what it was asked. */
function fakeAi(clock: { t: number }, answer: (req: AiRequest, n: number) => AiAnswer): Ai & { asked: AiRequest[] } {
  const asked: AiRequest[] = [];
  return {
    asked,
    async generate(req) {
      asked.push(req);
      clock.t += 5_000;
      return answer(req, asked.length);
    },
  };
}
const busy: AiAnswer = { kind: "retry", reason: "HTTP 503" };
const IDLE = { seeded: true, customsDay: "2026-12-18", supplyDay: "2026-12-18" };
const at = (kst: string) => Date.parse(`2026-12-18T${kst}:00+09:00`);

/** Ticks every two minutes until the given time, as pg_cron does. */
async function tickUntil(clock: { t: number }, end: number, tick: () => Promise<unknown>) {
  while (clock.t < end) {
    const start = clock.t;
    await tick();
    clock.t = Math.max(start + 120_000, clock.t);
  }
}

describe("morning insight", () => {
  const ROWS: InsightRows = {
    date: "2026-12-17",
    china: [{ date: "2026-12-10", low: 1.66, high: 1.72 }, { date: "2026-12-17", low: 1.59, high: 1.65 }],
    fx: [{ date: "2026-12-10", krw: 197.62 }, { date: "2026-12-17", krw: 200.82 }],
    wholesale: [], retail: [], imports: null, supply: null,
  };
  const TEXT = {
    headline: "산지 값은 내렸지만 환율이 올라 원가는 덜 내렸습니다.",
    points: [
      { change: "일주일 사이 산지 값은 4.1% 내렸습니다.", meaning: "들여오는 원가를 낮추는 쪽입니다." },
      { change: "일주일 사이 환율은 1.6% 올랐습니다.", meaning: "산지 값이 내린 효과를 일부 깎습니다." },
    ],
  };
  function setup(start: string, answer: (req: AiRequest, n: number) => AiAnswer) {
    const clock = { t: at(start) };
    const store = new FakeStore(clock);
    store.state.set("plan", { ...IDLE });
    store.facts = structuredClone(ROWS);
    const ai = fakeAi(clock, answer);
    const tick = () => runTick({ ...deps(store, fakeHttp(clock, []), clock, { lanes: ["ai"] }), ai });
    return { clock, store, ai, tick };
  }

  it("is ready before 08:00 and asks the model once for the day's unchanged figures", async () => {
    const { clock, store, ai, tick } = setup("06:50", () => ({ kind: "ok", json: TEXT }));
    await tickUntil(clock, at("07:18"), tick);
    expect(ai.asked).toHaveLength(0); // the 07:00 collection is still coming in
    await tickUntil(clock, at("08:00"), tick);
    expect(store.insights.get("2026-12-17")).toMatchObject({ kind: "ai", headline: TEXT.headline, points: TEXT.points, model: "gemini-3.6-flash" });
    await tickUntil(clock, at("23:50"), tick);
    expect(ai.asked).toHaveLength(1);
    expect(ai.asked[0].timeoutMs).toBeLessThanOrEqual(100_000);
  });

  it("moves to the next model after the first keeps failing, still before 08:00", async () => {
    const { clock, store, ai, tick } = setup("07:20", (req) => (req.model === "gemini-3.6-flash" ? busy : { kind: "ok", json: TEXT }));
    await tickUntil(clock, at("08:00"), tick);
    expect(ai.asked.map((a) => a.model)).toEqual(["gemini-3.6-flash", "gemini-3.6-flash", "gemini-3.6-flash", "gemini-3.8-flash"]);
    expect(store.insights.get("2026-12-17")).toMatchObject({ kind: "ai", model: "gemini-3.8-flash" });
  });

  it("shows the default sentence while every model fails, and replaces it when one answers later", async () => {
    let up = false;
    const { clock, store, ai, tick } = setup("07:20", () => (up ? { kind: "ok", json: TEXT } : busy));
    await tickUntil(clock, at("09:10"), tick);
    expect(ai.asked).toHaveLength(6);
    expect(store.insights.get("2026-12-17")).toMatchObject({ kind: "fallback", headline: "진샹 일반 혼급은 1kg에 651원입니다. 일주일 전보다 원화로 2.6% 내렸습니다.", model: null });
    up = true;
    await tickUntil(clock, at("09:40"), tick);
    expect(store.insights.get("2026-12-17")).toMatchObject({ kind: "ai" });
  });

  it("never stores a text that breaks a check", async () => {
    const { clock, store, tick } = setup("07:20", () => ({ kind: "ok", json: { ...TEXT, headline: "지금 사 두기 좋은 때입니다." } }));
    await tickUntil(clock, at("09:00"), tick);
    expect(store.insights.get("2026-12-17")!.kind).toBe("fallback");
  });

  it("writes again when a quoted figure changes, at most twice a day", async () => {
    const { clock, store, ai, tick } = setup("07:20", (req) => {
      const pct = /산지 값[^\n]*?일주일 전보다 ([\d.]+)% 내림/.exec((req.parts[0] as { text: string }).text)![1];
      return { kind: "ok", json: { ...TEXT, points: [{ ...TEXT.points[0], change: `일주일 사이 산지 값은 ${pct}% 내렸습니다.` }, TEXT.points[1]] } };
    });
    await tickUntil(clock, at("09:00"), tick);
    store.facts!.china[1] = { date: "2026-12-17", low: 1.57, high: 1.63 };
    await tickUntil(clock, at("11:00"), tick);
    expect(ai.asked).toHaveLength(2);
    expect(store.insights.get("2026-12-17")!.points[0].change).toContain("5.3%");
    store.facts!.china[1] = { date: "2026-12-17", low: 1.55, high: 1.61 };
    await tickUntil(clock, at("23:50"), tick);
    expect(ai.asked).toHaveLength(2);
  });

  it("stops under the free limit of each model in a quota day, counting failures", async () => {
    const { clock, ai, tick } = setup("07:20", () => busy);
    await tickUntil(clock, at("16:59"), tick); // the quota day ends at 17:00 in Korea
    for (const model of ["gemini-3.6-flash", "gemini-3.8-flash"]) expect(ai.asked.filter((a) => a.model === model).length).toBeLessThan(20);
  });

  it("skips a model whose quota is used up and uses the configured order", async () => {
    const { clock, store, ai } = setup("07:20", (req) => (req.model === "a" ? { kind: "unavailable", reason: "HTTP 429" } : { kind: "ok", json: TEXT }));
    await runTick({ ...deps(store, fakeHttp(clock, []), clock, { lanes: ["ai"] }), ai, models: ["a", "b"] });
    expect(ai.asked.map((a) => a.model)).toEqual(["a", "b"]);
    expect(store.insights.get("2026-12-17")).toMatchObject({ model: "b" });
  });
});

describe("China supply sheets", () => {
  const URL_DEC = "https://scs.moa.gov.cn/jcyj/202612/t20261217_6490000.htm";
  const COLUMN = {
    label: "2027年（12月预测）", total_supply: 1942, opening_stock: 297, planted_area: 1283, production: 1645, yield_per_mu: 1.28, imports: 0.04,
    total_demand: 1942, domestic_consumption: 1267, fresh: 547, processing: 449, seed: 223, loss: 48, exports: 338, closing_stock: 337, wholesale_price: "9000-10000",
  };
  const sheet = (over = {}): AiAnswer => ({ kind: "ok", json: { columns: [{ ...COLUMN, label: "2026年" }, { ...COLUMN, ...over }] } });
  const list = `<li ><a href="./202612/t20261217_6490000.htm" title='中国大蒜年度供需平衡表详细版（2026年12月会商发布）'><span class="sj_gztzle">x</span><span class="sj_gztzri">2026-12-17</span></a></li>`;
  function setup(answer: (req: AiRequest, n: number) => AiAnswer, post = `<img src="./W020261217600025965966.png">`) {
    const clock = { t: at("06:00") };
    const store = new FakeStore(clock);
    store.state.set("plan", { ...IDLE, supplyDay: "2026-12-17" });
    const http = fakeHttp(clock, [(u) => (u.pathname.startsWith("/jcyj/index") ? { status: 200, text: list } : u.href === URL_DEC ? { status: 200, text: post } : undefined)]);
    const ai = fakeAi(clock, answer);
    const tick = () => runTick({ ...deps(store, http, clock, { lanes: ["moa", "ai"] }), ai });
    return { clock, store, http, ai, tick };
  }

  it("finds a new sheet and stores it after two readings agree, before 08:00", async () => {
    const { clock, store, http, ai, tick } = setup(() => sheet());
    await tickUntil(clock, at("08:00"), tick);
    expect(ai.asked).toHaveLength(2);
    expect(store.supply.get("2026-12")).toMatchObject({ forecast_year: 2027, production: 1645, closing_stock: 337, wholesale_price: 9, wholesale_price_high: 10, source: "auto", source_url: URL_DEC });
    expect(new Set(http.calls.map((c) => c.url.host))).toEqual(new Set(["scs.moa.gov.cn"]));
  });

  it("reads again when the sums fail, and leaves blank a figure two readings disagree on", async () => {
    const { clock, store, tick } = setup((_, n) => (n === 1 ? sheet({ exports: 388 }) : n === 2 ? sheet() : sheet({ wholesale_price: "8000-10000" })));
    await tickUntil(clock, at("08:00"), tick);
    expect(store.supply.get("2026-12")).toMatchObject({ exports: 338, yield_per_mu: 1.28, wholesale_price: null, wholesale_price_high: null });
  });

  it("stores nothing when no reading adds up, and keeps the notice for the screen", async () => {
    const { clock, store, ai, tick } = setup(() => sheet({ exports: 388 }));
    await tickUntil(clock, at("12:00"), tick);
    expect(store.supply.size).toBe(0);
    expect(store.notices.get("2026-12")).toMatchObject({ publishedOn: "2026-12-17", url: URL_DEC });
    expect(ai.asked).toHaveLength(6);
  });

  it("leaves a meeting someone typed in alone", async () => {
    const { clock, store, ai, tick } = setup(() => sheet());
    store.supply.set("2026-12", { meeting: "2026-12", production: 1 } as SupplyReportRow);
    await tickUntil(clock, at("08:00"), tick);
    expect(ai.asked).toHaveLength(0);
    expect(store.supply.get("2026-12")).toMatchObject({ production: 1 });
  });
});

it("allows a slow domestic request but preserves its retry and market cursor", async () => {
  const clock = { t: KST_0930_DEC18 };
  const store = new FakeStore(clock);
  await store.setState("plan", {seeded:true,slot:"2026-12-18T09",chinaHour:"2026-12-18T09",customsDay:"2026-12-18"});
  await seedOnly(store,[{job_key:"at:2026-12-17",source:"at",lane:"datagokr",priority:10,sort_key:"2026-12-17",params:{date:"2026-12-17",next:8}}]);
  const http=fakeHttp(clock,[]);
  let observed=0;
  http.get=async (_raw:string, timeout?:number)=>{
    observed=timeout??0;
    throw new Error("TimeoutError");
  };
  await runTick(deps(store,http,clock,{lanes:["datagokr"]}));
  expect(observed).toBe(63000);
  expect(store.jobs.get("at:2026-12-17")).toMatchObject({status:"pending",attempts:1,params:{next:8}});
});
