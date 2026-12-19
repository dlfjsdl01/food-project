import { describe, expect, it } from "vitest";

import { REGIONS } from "@/supabase/functions/_shared/catalog.ts";

import { buildFacts } from "@/supabase/functions/_shared/insight.ts";

import { greeting, joinAnd } from "./format";
import {
  type DashboardInput,
  baselineFor,
  buildDashboard,
  change,
  importMonths,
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
      { rate_date: "2026-12-17", currency: "USD", krw: 1350.8 },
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
  it("rounds to one decimal, shows ▲/▼, and calls anything under 0.05% flat", () => {
    expect(change(101.25, 100)).toEqual({ dir: "up", text: "▲ 1.3%" });
    expect(change(98, 100)).toEqual({ dir: "down", text: "▼ 2.0%" });
    expect(change(100.049, 100)).toEqual({ dir: "flat", text: "– 0.0%" });
    expect(change(99.96, 100)).toEqual({ dir: "flat", text: "– 0.0%" });
    expect(change(100, null)).toBeNull();
  });

  it("compares with the closest earlier day that has data when the exact day has none", () => {
    const pts = [
      { date: "2026-12-08", value: 1 },
      { date: "2026-12-10", value: 2 },
      { date: "2026-12-17", value: 3 },
    ];
    expect(baselineFor(pts, "2026-12-17", 7)?.value).toBe(2); // 12-10 exactly
    expect(baselineFor(pts, "2026-12-16", 7)?.value).toBe(1); // 12-09 has nothing → 12-08
    expect(baselineFor(pts, "2026-12-08", 1)).toBeNull();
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
    expect(greeting("2026-12-18", "2026-12-17", "2026-12-17")).toBe("2026년 12월 18일(금) 아침 · 12월 17일(목)까지의 자료");
    expect(greeting("2026-12-18", "2025-03-02", "2026-12-17")).toBe("2025년 3월 2일(일) 자료를 보고 있습니다");
  });

  it("shows no data for a day before 2024-01-01", () => {
    const view = buildDashboard(input({ date: "2023-06-03" }));
    expect(view).toMatchObject({ beforeRecord: true, greeting: "2023년 6월 3일(토) 자료를 찾고 있습니다", china: [], kpis: [] });
  });
});

describe("China origin prices", () => {
  it("converts the mid price with that day's 원/위안 and compares the mid in 元", () => {
    const view = buildDashboard(
      input({
        china: [price("2026-12-16", "jinxiang", "ybhj", 1.5, 1.6), price("2026-12-17", "jinxiang", "ybhj", 1.57, 1.67)],
        chinaArticles: [{ region: "jinxiang", price_date: "2026-12-17" }],
      }),
    );
    const cell = view.china.find((r) => r.key === "jinxiang")!.grades.ybhj;
    // (1.57 + 1.67) / 2 × 2 × 200.82 = 650.66… → 651
    expect(cell).toMatchObject({ kind: "price", low: 1.57, high: 1.67, krwPerKg: 651, date: "2026-12-17", late: false });
    // 1.62 vs 1.55 → +4.5%
    expect(cell.kind === "price" && cell.change).toEqual({ dir: "up", text: "▲ 4.5%" });
  });

  it("keeps a region that does not post the chosen grade, and marks only the late regions", () => {
    const view = buildDashboard(
      input({
        china: [price("2026-12-17", "jinxiang", "ybhj", 1.57, 1.67), price("2026-12-15", "fengxian", "ybhj", 1.52, 1.64)],
        chinaArticles: REGIONS.map((r) => ({ region: r.key, price_date: r.key === "fengxian" ? "2026-12-15" : "2026-12-17" })),
      }),
    );
    expect(view.china).toHaveLength(9);
    const cangshan = view.china.find((r) => r.key === "cangshan")!;
    expect(cangshan.grades.ybhj).toEqual({ kind: "none" });
    expect(cangshan.late).toBe(false);
    const fengxian = view.china.find((r) => r.key === "fengxian")!;
    expect(fengxian).toMatchObject({ date: "2026-12-15", late: true });
    expect(fengxian.grades.ybhj).toMatchObject({ kind: "price", date: "2026-12-15", late: true });
    expect(view.china.find((r) => r.key === "jinxiang")!.late).toBe(false);
    expect(view.alerts[0]).toBe("大蒜网에 펑현(丰县)의 12월 17일(목) 시세가 올라오지 않아, 마지막으로 받은 12월 15일(화) 값을 보여 드립니다.");
    expect(view.alerts).toHaveLength(1 + 3); // China, plus aT, KAMIS and customs, which have no rows in this fixture
    expect(view.freshness[0]).toEqual({ label: "중국 산지 시세 (大蒜网)", value: "12월 17일(목) · 1곳은 새 자료 아직 없음", late: true });
  });
});

describe("late notices", () => {
  it("joins the late regions with 과/와 like a sentence", () => {
    expect(joinAnd([{ text: "펑현(丰县)", spoken: "펑현" }, { text: "화이양(淮阳)", spoken: "화이양" }])).toBe("펑현(丰县)과 화이양(淮阳)");
    expect(joinAnd([{ text: "A(甲)", spoken: "치현" }, { text: "B(乙)", spoken: "피저우" }, { text: "C(丙)", spoken: "펑현" }])).toBe("A(甲), B(乙)와 C(丙)");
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

  it("lists the core items, says when an item did not trade, and weighs the price by volume", () => {
    const view = buildDashboard(
      input({
        atDays: [day("2026-12-16"), day("2026-12-17")],
        atDaily: [
          at("2026-12-16", "깐마늘", "국산", 40000, 300_000_000),
          at("2026-12-17", "깐마늘", "국산", 38200, 299_564_400),
          at("2026-12-17", "깐마늘", "수입", 40, 206_000),
        ],
      }),
    );
    const rows = view.at.map((r) => `${r.item}|${r.origin}`);
    expect(rows.slice(0, 5)).toEqual(["깐마늘|국산", "깐마늘|수입", "냉동 마늘|수입", "통마늘 (난지형)|국산", "통마늘 (한지형)|국산"]);
    expect(view.at[0]).toMatchObject({ kind: "trade", tons: 38.2, avg: 7842, date: "2026-12-17", late: false });
    expect(view.at[0].kind === "trade" && view.at[0].change).toEqual({ dir: "up", text: "▲ 4.6%" });
    expect(view.at[1]).toMatchObject({ kind: "trade", tons: 0.04 }); // small imported lots are shown as they are
    expect(view.at[2]).toMatchObject({ kind: "none", date: "2026-12-17" });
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
    expect(view.at[0]).toMatchObject({ kind: "trade", date: "2026-12-17", late: true, tons: 38.2 });
    expect(view.freshness[1]).toMatchObject({ label: "전국 도매시장 거래가 (aT)", late: true });
  });
});

describe("KAMIS", () => {
  const k = (survey_date: string, kind: "wholesale" | "retail", item_code: string, row_variety: string, unit_price: number, unit_size: number, krw_per_kg: number) => ({
    survey_date,
    kind,
    item_code,
    item_name: item_code === "258" ? "깐마늘(국산)" : "피마늘",
    row_variety,
    unit: "kg",
    unit_size,
    unit_price,
    krw_per_kg,
    market_count: 5,
  });

  it("shows the published unit with 원/kg, and says when a price was not published", () => {
    const view = buildDashboard(
      input({
        kamis: [
          k("2026-12-16", "wholesale", "258", "", 162000, 20, 8100),
          k("2026-12-16", "retail", "258", "", 10133, 1, 10133),
          k("2026-12-16", "wholesale", "244", "한지", 82000, 10, 8200),
        ],
      }),
    );
    expect(view.kamis[0]).toMatchObject({ name: "깐마늘 (국산)", wholesale: { price: 162000, unit: "20kg", krwPerKg: 8100 }, retail: { price: 10133, unit: "1kg" } });
    expect(view.kamis.find((r) => r.name === "피마늘 한지")).toMatchObject({ retail: null });
    // 12-17 is a Thursday, so KAMIS should have published it
    expect(view.kamis[0]).toMatchObject({ date: "2026-12-16", late: true });
  });

  it("does not call a weekend reference day late for KAMIS and the exchange rate", () => {
    const view = buildDashboard(
      input({
        date: "2026-12-19",
        latest: "2026-12-19",
        kamis: [k("2026-12-18", "wholesale", "258", "", 162000, 20, 8100)],
        fx: [{ rate_date: "2026-12-18", currency: "CNY", krw: 200 }],
      }),
    );
    expect(view.kamis[0].late).toBe(false);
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
        customsMonths: [{ ym: "2026-11", confirmed: true }],
        imports: [
          row("2026-11", "CN", "중국", "0710802000", 3_912_400, 4_498_300),
          row("2026-11", "VN", "베트남", "0710802000", 62_000, 68_200),
          row("2025-11", "CN", "중국", "0710802000", 3_615_900, 4_000_000),
        ],
      }),
    );
    const imp = view.imports;
    expect(imp.rows.map((r) => r.countryName)).toEqual(["중국", "베트남"]);
    expect(imp.rows[0]).toMatchObject({ item: "냉동 마늘", tons: 3912.4, kusd: 4498.3, usdPerKg: 4498300 / 3912400, krwPerKg: Math.round((4498300 / 3912400) * 1400) });
    expect(imp.rows[0].yoy).toEqual({ dir: "up", text: "▲ 8.2%" });
    expect(imp.rows[1].yoy).toBeNull();
    expect(imp.rows[1].noLastYear).toBe(true);
    expect(imp.total).toMatchObject({ tons: 3974.4, kusd: 4566.5 });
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
    expect(view.charts[1].points).toEqual([{ date: "2026-10-01", value: Math.round(1.6 * 1390) }]);

    const nothingConfirmed = buildDashboard(
      input({
        customsMonths: [{ ym: "2026-11", confirmed: false }],
        fxMonthly: [{ ym: "2026-11", currency: "USD", krw: 1400 }],
        chartImports: [row("2026-11", "CN", "중국", "0703201000", 10_000, 9_000)],
      }),
    );
    expect(nothingConfirmed.charts[1].points).toEqual([]);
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
      ).imports.frozenCost;

    it("adds 27% to China's price and averages that month's 가락 trades by weight", () => {
      const trades = [trade("2026-11-23", 1000, 3_000_000), trade("2026-11-30", 3000, 7_800_000), trade("2026-12-07", 3000, 30_000_000)];
      // 0.88달러 × 1,400원 × 1.27
      expect(frozen({ frozenTrades: trades })).toEqual({ month: "11월", krwPerKg: 1565, wholesale: { krwPerKg: 2700, tons: 4 } });
    });

    it("leaves the wholesale price out when nothing usable was traded", () => {
      expect(frozen()).toMatchObject({ wholesale: null });
      expect(frozen({ frozenTrades: [trade("2026-11-30", 10, 30_000, "상자"), trade("2026-11-30", 0, 0)] })).toMatchObject({ wholesale: null });
    });

    it("shows nothing without the month's exchange rate or China's imports", () => {
      expect(frozen({ fxMonthly: [] })).toBeNull();
      expect(frozen({ imports: [row("2026-11", "VN", "베트남", "0710802000", 1_000_000, 9_000_000)] })).toBeNull();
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
    expect(view.supply).toMatchObject({ meeting: "2026년 9월 회의", publishedOn: "2026년 9월 22일(화)", origin: "2026년 10월 10일(토) 직접 입력" });
    const cells = Object.fromEntries(view.supply!.cells.map((c) => [c.label.split(" ")[0], c]));
    expect(cells["연말"].change).toEqual({ dir: "up", text: "▲ 13.5%" });
    expect(cells["수출량"].sub).toBe("직전 발표보다 15만 톤 적음");
    expect(view.freshness.find((f) => f.label === "중국 수급표")!.value).toBe("2026년 9월 발표");
  });

  it("shows a sheet read automatically with its forecast year and the price range in 위안 and 원", () => {
    const auto = { ...report("2026-09", "2026-09-22", 338), source: "auto" as const, forecast_year: 2026, wholesale_price: 9, wholesale_price_high: 10, price_month: null };
    const { supply } = buildDashboard(input({ supply: [auto] }));
    expect(supply).toMatchObject({ forecast: "2026년 전망", origin: "원문에서 자동으로 읽음" });
    // 200.82원/위안 on the reference day
    expect(supply!.cells.at(-1)).toMatchObject({ label: "전국 도매 평균가", value: "9–10", unit: "위안/kg", sub: "약 1,807–2,008원/kg" });
  });

  it("says a new sheet is not read yet while showing the one before, until it is stored", () => {
    const notices = [{ meeting: "2026-12", published_on: "2026-12-17" }];
    const waiting = buildDashboard(input({ supply: [report("2026-09", "2026-09-22", 338)], supplyNotices: notices }));
    expect(waiting.alerts.join(" ")).toContain("중국 수급표 새 발표(2026년 12월)를 아직 읽지 못했습니다");
    expect(waiting.supply!.meetingYm).toBe("2026-09");
    const read = buildDashboard(input({ supply: [report("2026-12", "2026-12-17", 341), report("2026-09", "2026-09-22", 338)], supplyNotices: notices }));
    expect(read.alerts.join(" ")).not.toContain("중국 수급표");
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
    expect(facts.find((f) => f.key === "origin.day")!.text).toContain(cell.change!.text.replace(/^[▲▼] /, ""));
  });
});
