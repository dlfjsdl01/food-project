import { describe, expect, it } from "vitest";

import { REGIONS } from "@/supabase/functions/_shared/catalog.ts";

import { buildFacts } from "@/supabase/functions/_shared/insight.ts";

import { change } from "@/supabase/functions/_shared/compare.ts";

import { greeting, importWeight, topicParticle, weight } from "./format";
import {
  type DashboardInput,
  baseline,
  buildDashboard,
  importMonths,
  moved,
  pickCmp,
  pickDate,
} from "./model";

function input(over: Partial<DashboardInput> = {}): DashboardInput {
  return {
    today: "2026-12-18",
    date: "2026-12-17",
    latest: "2026-12-17",
    cmp: "d1",
    fx: [
      { rate_date: "2026-12-16", currency: "CNY", krw: 199.48 },
      { rate_date: "2026-12-17", currency: "CNY", krw: 200.82 },
    ],
    fxMonthly: [{ ym: "2026-11", currency: "USD", krw: 1400 }],
    china: [],
    chinaArticles: [],
    jinxiangHistory: [],
    atDaily: [],
    atDays: [],
    kamis: [],
    customsMonths: [],
    imports: [],
    totals: [],
    chartImports: [],
    frozenTrades: [],
    supply: [],
    supplyNotices: [],
    insight: null,
    ym: null,
    country: null,
    ...over,
  };
}

const price = (price_date: string, region: string, grade: string, low: number, high: number) => ({ price_date, region, grade, low, high });

describe("changes", () => {
  it("keeps the shared wording the insight is checked against", () => {
    expect(change(101.25, 100)).toEqual({ dir: "up", text: "▲ 1.3%" });
    expect(change(100.049, 100)).toEqual({ dir: "flat", text: "– 0.0%" });
  });

  it("rounds to one decimal, shows ▲/▼, and calls anything under 0.05% 변동 없음", () => {
    expect(moved(98, 100)).toEqual({ dir: "down", text: "▼ 2.0%" });
    expect(moved(99.96, 100)).toEqual({ dir: "flat", text: "– 변동 없음" });
    expect(moved(99.96, 100, { unit: "원" })).toEqual({ dir: "flat", text: "– 변동 없음" });
    expect(moved(100, null)).toBeNull();
  });

  it("puts the difference of the two values as shown before the percentage", () => {
    expect(moved(650.66, 667.96, { unit: "원" })?.text).toBe("▼ 17원 (2.6%)"); // 651 and 668
    expect(moved(200.82, 197.62, { unit: "원", digits: 2 })?.text).toBe("▲ 3.20원 (1.6%)");
    expect(moved(300.4, 300, { unit: "원" })?.text).toBe("▲ 0.1%"); // both read 300
  });

  it("compares with the closest earlier day that has data, up to 10 days before the wanted one", () => {
    const pts = [{ date: "2026-12-08" }, { date: "2026-12-10" }, { date: "2026-12-17" }];
    expect(baseline(pts, "2026-12-17", 7)?.date).toBe("2026-12-10");
    expect(baseline(pts, "2026-12-16", 7)?.date).toBe("2026-12-08");
    expect(baseline([{ date: "2026-11-30" }], "2026-12-17", 7)?.date).toBe("2026-11-30"); // 10 days before 12-10
    expect(baseline([{ date: "2026-11-29" }], "2026-12-17", 7)).toBeNull();
    expect(baseline(pts, "2026-12-17", 365)).toBeNull();
  });

  it("starts from a week ago", () => {
    expect(pickCmp(undefined)).toBe("w1");
    expect(pickCmp("d1")).toBe("d1");
    expect(pickCmp("nonsense")).toBe("w1");
  });
});

describe("wording", () => {
  it("chooses 은/는 and the weight unit", () => {
    expect(topicParticle("라이우")).toBe("는");
    expect(topicParticle("창산")).toBe("은");
    expect([weight(31490), weight(1000), weight(212.5)]).toEqual(["31.5톤", "1.0톤", "213kg"]);
    expect([importWeight(4_056_990), importWeight(42_800), importWeight(191), importWeight(9)]).toEqual(["4,057톤", "42.8톤", "0.19톤", "9kg"]);
  });
});

describe("reference date", () => {
  it("opens on the latest day, clamps later days and keeps days before the record start", () => {
    expect(pickDate(undefined, "2026-12-17")).toBe("2026-12-17");
    expect(pickDate("2027-01-05", "2026-12-17")).toBe("2026-12-17");
    expect(pickDate("not-a-date", "2026-12-17")).toBe("2026-12-17");
    expect(pickDate("2026-02-30", "2026-12-17")).toBe("2026-12-17");
    expect(pickDate("2025-03-02", "2026-12-17")).toBe("2025-03-02");
    expect(pickDate("2023-06-03", "2026-12-17")).toBe("2023-06-03");
  });

  it("greets with today's morning and the reference date, or names the past day being viewed", () => {
    expect(greeting("2026-12-18", "2026-12-17", "2026-12-17")).toEqual({ title: "12월 18일(금) 아침", subtitle: "12월 17일(목)까지의 자료입니다" });
    expect(greeting("2026-12-18", "2025-03-02", "2026-12-17")).toMatchObject({ subtitle: "2025년 3월 2일(일) 자료를 보고 있습니다" });
  });

  it("shows no data for a day before 2024-01-01", () => {
    const view = buildDashboard(input({ date: "2023-06-03" }));
    expect(view).toMatchObject({ beforeRecord: true, subtitle: "2023년 6월 3일(토) 기록을 찾고 있습니다", china: [], freshness: [] });
  });
});

const kpi = (view: ReturnType<typeof buildDashboard>, name: string) => [...view.daily.kpis, ...view.monthly.kpis].find((k) => k.name === name)!;

describe("China origin prices", () => {
  const week = { cmp: "w1" as const, fx: [{ rate_date: "2026-12-10", currency: "CNY" as const, krw: 197.62 }, { rate_date: "2026-12-17", currency: "CNY" as const, krw: 200.82 }] };
  const cellOf = (view: ReturnType<typeof buildDashboard>, region: string) => view.china.find((r) => r.key === region)!.grades.ybhj;

  it("compares the two days in 원, each at its own exchange rate", () => {
    const view = buildDashboard(input({ ...week, china: [price("2026-12-10", "jinxiang", "ybhj", 1.64, 1.74), price("2026-12-17", "jinxiang", "ybhj", 1.57, 1.67)] }));
    // 1.62 × 2 × 200.82 = 650.66 against 1.69 × 2 × 197.62 = 667.96; in 위안 alone it fell 4.1%
    expect(cellOf(view, "jinxiang")).toMatchObject({ kind: "price", krwPerKg: 651, asOf: null, change: { dir: "down", text: "▼ 2.6%" } });
    expect(kpi(view, "진샹 일반 혼급")).toMatchObject({ value: "651", change: { text: "▼ 17원 (2.6%)" } });
    expect(kpi(view, "원/위안 환율")).toMatchObject({ value: "200.82", change: { text: "▲ 3.20원 (1.6%)" } });
    expect(view.daily.basis).toBe("12월 17일(목) · 일주일 전보다");
  });

  it("says why 진샹 moved: 위안, the exchange rate, and 원", () => {
    const why = (low: number, high: number, krw: number) =>
      buildDashboard(
        input({
          cmp: "w1",
          fx: [{ rate_date: "2026-12-10", currency: "CNY", krw: 200 }, { rate_date: "2026-12-17", currency: "CNY", krw }],
          china: [price("2026-12-10", "jinxiang", "ybhj", 1.6, 1.8), price("2026-12-17", "jinxiang", "ybhj", low, high)],
        }),
      ).chinaWhy.ybhj!;
    const fell = why(1.5, 1.7, 204);
    expect(fell.title).toBe("진샹 일반 혼급, 왜 변했나");
    expect(fell.parts.map((p) => `${p.label} ${p.change.text}`)).toEqual(["중국 값 (위안) ▼ 5.9%", "원/위안 환율 ▲ 2.0%", "원화로 본 값 ▼ 4.0%"]);
    expect(fell.text).toBe("중국 값은 내렸지만 환율이 올라 원화로는 4.0%만 내렸습니다.");
    expect(why(1.59, 1.79, 204).text).toBe("중국 값은 내렸지만 환율이 올라 원화로는 1.4% 올랐습니다.");
    expect(why(1.7, 1.9, 204).text).toBe("중국 값과 환율이 모두 올라 원화로는 8.0% 올랐습니다.");
    expect(why(1.6, 1.8, 196).text).toBe("중국 값은 그대로인데 환율이 내려 원화로는 2.0% 내렸습니다.");
    expect(why(1.5, 1.7, 200).text).toBe("환율은 그대로인데 중국 값이 내려 원화로는 5.9% 내렸습니다.");
    expect(why(1.6, 1.8, 200).text).toBe("중국 값과 환율이 모두 거의 그대로여서 원화로는 거의 그대로입니다.");
  });

  it("leaves the reason out without a day to compare with, and says so in the change", () => {
    const view = buildDashboard(input({ ...week, cmp: "y1", china: [price("2026-12-17", "jinxiang", "ybhj", 1.57, 1.67)] }));
    expect(view.chinaWhy.ybhj).toBeNull();
    expect(kpi(view, "진샹 일반 혼급").change).toBeNull();
    expect(view.daily.noBaseline).toBe("1년 전 자료 없음");
  });

  it("drops a region from a grade after 10 days without a quote, and dates only the late ones", () => {
    const view = buildDashboard(
      input({
        china: [
          price("2026-12-17", "jinxiang", "ybhj", 1.57, 1.67),
          price("2026-12-16", "fengxian", "ybhj", 1.52, 1.64),
          price("2026-12-07", "qixian", "ybhj", 1.5, 1.6),
          price("2026-12-06", "laiwu", "ybhj", 1.5, 1.6),
        ],
        chinaArticles: REGIONS.map((r) => ({ region: r.key, price_date: r.key === "fengxian" ? "2026-12-16" : "2026-12-17" })),
      }),
    );
    expect(cellOf(view, "cangshan")).toEqual({ kind: "none" });
    expect(cellOf(view, "laiwu")).toEqual({ kind: "none" });
    expect(cellOf(view, "qixian")).toMatchObject({ kind: "price" });
    expect(cellOf(view, "jinxiang")).toMatchObject({ asOf: null });
    expect(cellOf(view, "fengxian")).toMatchObject({ asOf: { text: "12월 16일(수) 값", late: true } });
    expect(view.freshness[0]).toEqual({ label: "중국 산지 시세 (大蒜网)", value: "1곳은 12월 16일(수) 값입니다 (펑현)", late: true });
  });
});

describe("late notices", () => {
  const fx = (rate_date: string) => ({ rate_date, currency: "CNY" as const, krw: 200 });
  const about = (over: Partial<DashboardInput>, word: string) => buildDashboard(input(over)).alerts.find((a) => a.title.includes(word));

  it("raises a notice from two missing weekdays on, and not for one", () => {
    expect(about({ fx: [fx("2026-12-16")] }, "환율")).toBeUndefined();
    expect(about({ fx: [fx("2026-12-15")] }, "환율")).toMatchObject({ title: "환율 값이 이틀째 들어오지 않았습니다", text: expect.stringContaining("12월 15일(화) 값") });
    expect(about({ fx: [fx("2026-12-10")] }, "환율")?.title).toContain("5일째");
  });

  it("does not count the weekend", () => {
    const monday = { date: "2026-12-14", latest: "2026-12-14" };
    expect(about({ ...monday, fx: [fx("2026-12-11")] }, "환율")).toBeUndefined();
    expect(about({ ...monday, fx: [fx("2026-12-10")] }, "환율")?.title).toContain("이틀째");
  });

  it("counts closed market days as received", () => {
    const day = (trade_date: string, row_count: number) => ({ trade_date, markets: 32, row_count, complete: true });
    const traded = { trade_date: "2026-12-14", item_group: "깐마늘", origin_group: "국산" as const, volume_kg: 2000, value_krw: 14_000_000, min_krw_per_kg: null, max_krw_per_kg: null };
    const closed = { atDaily: [traded], atDays: [day("2026-12-14", 1), day("2026-12-15", 0), day("2026-12-16", 0), day("2026-12-17", 0)] };
    expect(about(closed, "도매시장")).toBeUndefined();
    expect(buildDashboard(input(closed)).at.asOf).toEqual({ text: "12월 14일(월) 값", late: false });
    expect(about({ ...closed, atDays: closed.atDays.slice(0, 2) }, "도매시장")).toMatchObject({ title: "국내 도매시장 값이 이틀째 들어오지 않았습니다", text: expect.stringContaining("12월 14일(월) 값") });
  });
});

describe("aT settlements", () => {
  const day = (trade_date: string, complete = true, row_count = 10) => ({ trade_date, markets: 32, row_count, complete });
  const at = (trade_date: string, item_group: string, origin_group: "국산" | "수입", volume_kg: number, value_krw: number) => ({
    trade_date,
    item_group,
    origin_group,
    volume_kg,
    value_krw,
    min_krw_per_kg: 6900,
    max_krw_per_kg: 9150,
  });

  it("orders by volume, folds items under a tonne, and names those that did not trade", () => {
    const view = buildDashboard(
      input({
        atDays: [day("2026-12-16"), day("2026-12-17")],
        atDaily: [
          at("2026-12-16", "깐마늘", "국산", 40000, 300_000_000),
          at("2026-12-16", "풋마늘", "국산", 60, 300_000),
          at("2026-12-17", "깐마늘", "수입", 999, 5_994_000),
          at("2026-12-17", "냉동 마늘", "수입", 1000, 2_800_000),
          at("2026-12-17", "깐마늘", "국산", 38200, 299_564_400),
        ],
      }),
    );
    expect(view.at.rows.map((r) => `${r.item} ${r.origin}`)).toEqual(["깐마늘 국산", "냉동 마늘 수입"]);
    expect(view.at.rows[0]).toMatchObject({ kg: 38200, avg: 7842, change: { dir: "up", text: "▲ 4.6%" } });
    expect(view.at.small).toMatchObject([{ item: "깐마늘", origin: "수입", kg: 999, avg: 6000, change: null }]);
    expect(view.at.absent).toContain("풋마늘 국산");
    expect(view.at.asOf).toBeNull();
  });

  it("shows the last complete day as late while the reference day is still being collected", () => {
    const view = buildDashboard(
      input({
        date: "2026-12-18",
        latest: "2026-12-18",
        atDays: [day("2026-12-17"), day("2026-12-18", false, 4)],
        atDaily: [at("2026-12-17", "깐마늘", "국산", 38200, 299_564_400), at("2026-12-18", "깐마늘", "국산", 100, 800_000)],
      }),
    );
    expect(view.at).toMatchObject({ date: "2026-12-17", asOf: { text: "12월 17일(목) 값", late: true } });
    expect(kpi(view, "깐마늘 도매가")).toMatchObject({ value: "7,842", asOf: { text: "12월 17일(목) 값", late: true } });
    expect(view.freshness[1]).toEqual({ label: "전국 도매시장 거래가 (aT)", value: "12월 17일(목) 값입니다. 새 자료가 아직 없습니다", late: true });
  });
});

describe("KAMIS", () => {
  const k = (survey_date: string, kind: "wholesale" | "retail", item_code: string, row_variety: string, krw_per_kg: number) => ({
    survey_date,
    kind,
    item_code,
    item_name: item_code === "258" ? "깐마늘(국산)" : "피마늘",
    row_variety,
    unit: "kg",
    unit_size: 1,
    unit_price: krw_per_kg,
    krw_per_kg,
    market_count: 5,
  });

  it("gives wholesale and retail their own change, and leaves out what is not surveyed", () => {
    const view = buildDashboard(
      input({
        cmp: "w1",
        kamis: [
          k("2026-12-09", "wholesale", "258", "", 9000),
          k("2026-12-09", "retail", "258", "", 11435),
          k("2026-12-16", "wholesale", "258", "", 9125),
          k("2026-12-16", "retail", "258", "", 10345.4),
          k("2026-12-16", "wholesale", "244", "한지", 12600),
          k("2026-12-16", "wholesale", "244", "난지(대서)", 5962),
        ],
      }),
    );
    expect(view.kamis.rows.map((r) => `${r.name} ${r.variety}`)).toEqual(["깐마늘 국산", "피마늘 난지 대서종", "피마늘 한지"]);
    expect(view.kamis.rows[0]).toMatchObject({ wholesale: { krwPerKg: 9125, change: { text: "▲ 1.4%" } }, retail: { krwPerKg: 10345, change: { text: "▼ 9.5%" } } });
    expect(view.kamis.rows[1].retail).toBeNull();
    // 12-17 is a Thursday, so KAMIS should have published it
    expect(view.kamis.asOf).toEqual({ text: "12월 16일(수) 값", late: true });
    expect(kpi(view, "깐마늘 소매가")).toMatchObject({ value: "10,345", change: { text: "▼ 1,090원 (9.5%)" }, asOf: { text: "12월 16일(수) 값", late: true } });
  });

  it("dates Friday's values on a Saturday without calling them late", () => {
    const view = buildDashboard(
      input({
        date: "2026-12-19",
        latest: "2026-12-19",
        kamis: [k("2026-12-18", "wholesale", "258", "", 8100)],
        fx: [{ rate_date: "2026-12-18", currency: "CNY", krw: 200 }],
      }),
    );
    expect(view.kamis.asOf).toEqual({ text: "12월 18일(금) 값", late: false });
    expect(kpi(view, "원/위안 환율").asOf).toEqual({ text: "12월 18일(금) 값", late: false });
    expect(view.freshness.find((f) => f.label === "환율")!.late).toBe(false);
  });
});

describe("customs imports", () => {
  it("expects last month's figures from the 15th and the month before until then", () => {
    const months = [
      { ym: "2026-10", confirmed: true },
      { ym: "2026-11", confirmed: true },
    ];
    expect(importMonths("2026-12-17", months, null)).toMatchObject({ expected: "2026-11", shown: "2026-11", late: false });
    expect(importMonths("2026-12-10", months, null)).toMatchObject({ expected: "2026-10", shown: "2026-10", late: false });
    expect(importMonths("2026-12-17", [{ ym: "2026-10", confirmed: true }, { ym: "2026-11", confirmed: false }], null)).toMatchObject({ shown: "2026-10", late: true });
    expect(importMonths("2026-12-17", months, "2026-10").selected).toBe("2026-10");
    expect(importMonths("2026-12-17", months, "2026-12").selected).toBe("2026-11");
  });

  const row = (ym: string, country_code: string, country_name: string, hs_code: string, weight_kg: number, value_usd: number) => ({ ym, hs_code, country_code, country_name, weight_kg, value_usd });

  it("adds a total row, converts with that month's 원/달러, and says when nothing came a year before", () => {
    const view = buildDashboard(
      input({
        customsMonths: [{ ym: "2025-11", confirmed: true }, { ym: "2026-11", confirmed: true }],
        imports: [
          row("2026-11", "US", "미국", "0712901000", 600, 9_000),
          row("2026-11", "VN", "베트남", "0710802000", 62_000, 68_200),
          row("2026-11", "CN", "중국", "0710802000", 3_912_400, 4_498_300),
          row("2025-11", "CN", "중국", "0710802000", 3_615_900, 4_000_000),
        ],
      }),
    );
    const imp = view.imports;
    expect(imp.rows.map((r) => r.countryName)).toEqual(["중국", "베트남"]);
    expect(imp.small.map((r) => r.countryName)).toEqual(["미국"]); // under a tonne
    expect(imp.rows[0]).toMatchObject({ item: "냉동 마늘", kg: 3_912_400, kusd: 4498.3, usdPerKg: 4498300 / 3912400, krwPerKg: Math.round((4498300 / 3912400) * 1400) });
    expect(imp.rows[0].yoy).toEqual({ dir: "up", text: "▲ 8.2%" });
    expect(imp.rows[1].yoy).toBe("none");
    expect(imp.total!.kg).toBe(3_975_000); // the folded row counts too
  });

  it("does not call a month that is not on record a month without imports", () => {
    const view = buildDashboard(input({ customsMonths: [{ ym: "2026-11", confirmed: true }], imports: [row("2026-11", "CN", "중국", "0710802000", 3_912_400, 4_498_300)] }));
    expect(view.imports.rows[0].yoy).toBe("unknown");
    expect(view.monthly.noBaseline).toBe("1년 전 자료 없음");
    expect(kpi(view, "냉동 마늘 수입 가격").change).toBeNull();
  });

  it("draws the import price charts from confirmed months only", () => {
    const view = buildDashboard(
      input({
        customsMonths: [
          { ym: "2026-10", confirmed: true },
          { ym: "2026-11", confirmed: false },
        ],
        fxMonthly: [
          { ym: "2026-10", currency: "USD", krw: 1390 },
          { ym: "2026-11", currency: "USD", krw: 1400 },
        ],
        chartImports: [row("2026-10", "CN", "중국", "0703201000", 40_000, 64_000), row("2026-11", "CN", "중국", "0703201000", 10_000, 9_000)],
      }),
    );
    expect(view.charts[2].points).toEqual([{ date: "2026-10-01", value: 1.6 * 1390 }]);

    const nothingConfirmed = buildDashboard(
      input({
        customsMonths: [{ ym: "2026-11", confirmed: false }],
        fxMonthly: [{ ym: "2026-11", currency: "USD", krw: 1400 }],
        chartImports: [row("2026-11", "CN", "중국", "0703201000", 10_000, 9_000)],
      }),
    );
    expect(nothingConfirmed.charts[2].points).toEqual([]);
  });

  it("filters to one exporter without a total row", () => {
    const view = buildDashboard(
      input({
        country: "VN",
        customsMonths: [{ ym: "2026-11", confirmed: true }],
        imports: [row("2026-11", "CN", "중국", "0710802000", 3_912_400, 4_498_300), row("2026-11", "VN", "베트남", "0710802000", 62_000, 68_200)],
      }),
    );
    expect(view.imports.rows.map((r) => r.countryName)).toEqual(["베트남"]);
    expect(view.imports.total).toBeNull();
    expect(view.imports.countries.map((c) => c.code)).toEqual(["CN", "VN"]);
    expect(view.imports.frozenCost).toBeNull(); // the 27% is China's rate
  });

  describe("중국산 냉동 마늘 with duty", () => {
    const trade = (trade_date: string, total_qty: number, total_price: number, unit_name = "kg") => ({ trade_date, unit_name, total_qty, total_price });
    const frozen = (over: Partial<DashboardInput> = {}) =>
      buildDashboard(
        input({
          customsMonths: [{ ym: "2026-11", confirmed: true }],
          imports: [row("2026-11", "CN", "중국", "0710802000", 4_000_000, 3_520_000), row("2026-11", "VN", "베트남", "0710802000", 1_000_000, 9_000_000)],
          ...over,
        }),
      ).imports;

    it("adds 27% to China's price and averages that month's 가락 trades by weight", () => {
      const trades = [trade("2026-11-23", 1000, 3_000_000), trade("2026-11-30", 3000, 7_800_000), trade("2026-12-07", 3000, 30_000_000)];
      // 0.88달러 × 1,400원 × 1.27
      expect(frozen({ frozenTrades: trades }).frozenCost).toEqual({ month: "11월", price: 1232, duty: 333, total: 1565, wholesale: { krwPerKg: 2700, tons: 4 } });
    });

    it("shows three numbers that add up, whatever the rounding", () => {
      for (let usd = 3_000_000; usd < 3_000_400; usd += 7) {
        const c = frozen({ imports: [row("2026-11", "CN", "중국", "0710802000", 3_999, usd / 1000)] }).frozenCost!;
        expect(c.price + c.duty).toBe(c.total);
        expect(c.total).toBe(Math.round((usd / 1000 / 3_999) * 1400 * 1.27));
      }
    });

    it("leaves the wholesale price out when nothing usable was traded", () => {
      expect(frozen().frozenCost).toMatchObject({ wholesale: null });
      expect(frozen({ frozenTrades: [trade("2026-11-30", 10, 30_000, "상자"), trade("2026-11-30", 0, 0)] }).frozenCost).toMatchObject({ wholesale: null });
    });

    it("shows nothing without the month's exchange rate or China's imports", () => {
      expect(frozen({ fxMonthly: [] }).frozenCost).toBeNull();
      expect(frozen({ imports: [row("2026-11", "VN", "베트남", "0710802000", 1_000_000, 9_000_000)] }).frozenCost).toBeNull();
    });

    it("says why it is cheaper than a year ago, and leaves only that out without last year", () => {
      const before = {
        customsMonths: [{ ym: "2025-11", confirmed: true }, { ym: "2026-11", confirmed: true }],
        imports: [row("2026-11", "CN", "중국", "0710802000", 1000, 880), row("2025-11", "CN", "중국", "0710802000", 1000, 1000)],
        fxMonthly: [{ ym: "2026-11", currency: "USD" as const, krw: 1400 }, { ym: "2025-11", currency: "USD" as const, krw: 1450 }],
      };
      const view = buildDashboard(input(before));
      expect(view.imports.frozenWhy).toMatchObject({
        title: "1년 전보다 왜 싸졌나",
        text: "달러 가격과 환율이 모두 내려 원화 가격은 15.0% 내렸습니다. 달러 가격이 내린 영향이 더 큽니다.",
      });
      expect(kpi(view, "냉동 마늘 수입 가격")).toMatchObject({ value: "1,232", change: { text: "▼ 218원 (15.0%)" } });
      expect(frozen()).toMatchObject({ frozenWhy: null, frozenCost: { total: 1565 } });
      expect(buildDashboard(input({ ...before, country: "VN", imports: [...before.imports, row("2026-11", "VN", "베트남", "0710802000", 1, 1)] })).imports).toMatchObject({ frozenWhy: null, frozenCost: null });
    });
  });
});

describe("China supply reports", () => {
  const report = (meeting: string, published_on: string, exports: number) => ({
    id: 1,
    meeting,
    published_on,
    source_url: null,
    planted_area: 1285,
    yield_per_mu: 1.28,
    production: 1645,
    exports,
    opening_stock: 297,
    closing_stock: 337,
    processing: 452,
    wholesale_price: 8.24,
    wholesale_price_high: null as number | null,
    price_month: addMonth(meeting) as string | null,
    source: "manual" as "manual" | "auto",
    forecast_year: null as number | null,
    created_at: "2026-10-10T01:00:00Z",
    updated_at: "2026-10-10T01:00:00Z",
  });
  function addMonth(m: string) {
    const [y, mo] = m.split("-").map(Number);
    return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
  }

  it("shows the report published by the reference day, with the year-end stock change and the export difference", () => {
    const reports = [report("2026-12", "2026-12-20", 341), report("2026-09", "2026-09-22", 338), report("2026-06", "2026-06-23", 353)];
    const view = buildDashboard(input({ supply: reports }));
    expect(view.supply).toMatchObject({ meeting: "2026년 9월 회의", forecast: null });
    const cells = Object.fromEntries(view.supply!.cells.map((c) => [c.label.split(" ")[0], c]));
    expect(cells["연말"].change).toEqual({ dir: "up", text: "▲ 13.5%" });
    expect(cells["수출량"].sub).toBe("지난 발표보다 15만 톤 적음");
    expect(view.freshness.find((f) => f.label === "중국 수급표")!.value).toBe("2026년 9월 발표");
  });

  it("shows a sheet read automatically with its forecast year and the price range in 위안 and 원", () => {
    const auto = { ...report("2026-09", "2026-09-22", 338), source: "auto" as const, forecast_year: 2026, wholesale_price: 9, wholesale_price_high: 10, price_month: null };
    const { supply } = buildDashboard(input({ supply: [auto] }));
    expect(supply).toMatchObject({ forecast: "2026년 전망" });
    // 200.82원/위안 on the reference day
    expect(supply!.cells.at(-1)).toMatchObject({ label: "전국 도매 평균가", value: "9–10", unit: "위안/kg", sub: "약 1,807–2,008원/kg" });
  });

  it("says a new sheet is not read yet while showing the one before, until it is stored", () => {
    const notices = [{ meeting: "2026-12", published_on: "2026-12-17" }];
    const waiting = buildDashboard(input({ supply: [report("2026-09", "2026-09-22", 338)], supplyNotices: notices }));
    const sheet = (v: typeof waiting) => v.freshness.find((f) => f.label === "중국 수급표")!;
    expect(sheet(waiting)).toEqual({ label: "중국 수급표", value: "2026년 9월 발표. 새 발표(2026년 12월)를 아직 읽지 못했습니다", late: true });
    expect(waiting.supply!.meetingYm).toBe("2026-09");
    const read = buildDashboard(input({ supply: [report("2026-12", "2026-12-17", 341), report("2026-09", "2026-09-22", 338)], supplyNotices: notices }));
    expect(sheet(read).late).toBe(false);
  });
});

describe("insight", () => {
  const insight = { data_date: "2026-12-17", kind: "ai" as const, headline: "원가는 덜 내렸습니다.", points: [{ change: "가", meaning: "나" }] };

  it("stays the same whatever the screen compares with, and is absent when none was made", () => {
    const views = (["d1", "w1", "y1"] as const).map((cmp) => buildDashboard(input({ cmp, insight })).insight);
    expect(views[0]).toEqual({ headline: "원가는 덜 내렸습니다.", points: insight.points, byAi: true, asOf: "12월 17일(목)까지의 자료" });
    expect(views[1]).toEqual(views[0]);
    expect(views[2]).toEqual(views[0]);
    expect(buildDashboard(input()).insight).toBeNull();
  });

  it("is written from the same prices and changes the tables show", () => {
    const china = [price("2026-12-16", "jinxiang", "ybhj", 1.6, 1.65), price("2026-12-17", "jinxiang", "ybhj", 1.59, 1.65)];
    const base = input({ china });
    const cell = buildDashboard(base).china.find((r) => r.key === "jinxiang")!.grades.ybhj;
    if (cell.kind !== "price") throw new Error("no price");
    const facts = buildFacts({
      date: "2026-12-17",
      china: china.map((r) => ({ date: r.price_date, low: r.low, high: r.high })),
      fx: base.fx.filter((r) => r.currency === "CNY").map((r) => ({ date: r.rate_date, krw: r.krw })),
      wholesale: [], retail: [], imports: null, supply: null,
    });
    expect(facts.find((f) => f.key === "cost.day")!.now).toBe(`1kg에 ${cell.krwPerKg}원`);
    // both compare in 원
    expect(facts.find((f) => f.key === "cost.day")!.text).toContain(cell.change!.text.replace(/^[▲▼] /, ""));
  });
});

it("does not repeat an ambiguous stored currency or report forecast stock as actual",()=>{
  const view=buildDashboard(input({insight:{data_date:"2026-12-17", kind:"ai", headline:"재고가 늘었습니다.",points:[{change:"중국 산지 값이 10.6% 내렸습니다.",meaning:"연말 재고가 늘었습니다."}]}}));
  expect(JSON.stringify(view.insight)).not.toContain("재고가 늘었습니다");
});
