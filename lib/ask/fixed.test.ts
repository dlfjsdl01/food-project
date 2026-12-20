import { beforeAll, describe, expect, it } from "vitest";

import { loadDashboard } from "@/lib/dashboard/load";
import { type DashboardInput, type DashboardView, buildDashboard } from "@/lib/dashboard/model";
import { addDays, dateRange } from "@/supabase/functions/_shared/kst.ts";

import { curious, fixedQuestions, sentences } from "./fixed";
import { FIXTURE_NOW, fakeDb, fixtureTables } from "./fixture";
import { type AskExtra, NO_EXTRA, loadAskExtra } from "./load";
import type { Answer } from "./types";

const dashboard = (over: Partial<DashboardInput> = {}): DashboardInput => ({
  today: "2026-12-18",
  date: "2026-12-17",
  latest: "2026-12-17",
  cmp: "w1",
  fx: [
    { rate_date: "2026-12-10", currency: "CNY", krw: 190 },
    { rate_date: "2026-12-17", currency: "CNY", krw: 200 },
  ],
  fxMonthly: [],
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
});
const ask = (input: DashboardInput, extra: AskExtra = NO_EXTRA) => fixedQuestions(input, buildDashboard(input), extra);
const find = (qs: ReturnType<typeof ask>, key: string) => qs.find((q) => q.key === key);
const text = (a: Answer) => `${a.first} ${a.rest}`;
const cells = (a: Answer) => a.evidence!.rows.map((r) => r.cells.map((c) => [c.text, c.note, c.change?.text].filter(Boolean).join(" | ")));

const quote = (price_date: string, low: number, high: number) => ({ price_date, region: "jinxiang", grade: "ybhj", low, high });
const trade = (trade_date: string, avg: number, kg = 1000) => ({ trade_date, item_group: "깐마늘", origin_group: "국산" as const, volume_kg: kg, value_krw: avg * kg, min_krw_per_kg: null, max_krw_per_kg: null });
const full = (trade_date: string) => ({ trade_date, markets: 32, row_count: 10, complete: true });

describe("why 진샹 moved", () => {
  it("names the week's change in 원 first, then what pulled which way", () => {
    // 2.5 → 2.4 위안/근; 2.5×2×190 = 950, 2.4×2×200 = 960
    const q = find(ask(dashboard({ jinxiangHistory: [quote("2026-12-10", 2.45, 2.55), quote("2026-12-17", 2.35, 2.45)] })), "why")!;
    expect(q.q).toBe("진샹 일반 혼급은 왜 올랐나요?");
    expect(q.answer.first).toBe("일주일 사이 원화로 1.1% 올랐습니다.");
    expect(q.answer.rest).toBe("중국 값은 4.0% 내렸지만 환율이 5.3% 올라 원화로는 올랐습니다.");
    expect(q.answer.evidence!.sub).toBe("12월 10일(목)과 12월 17일(목)");
    expect(cells(q.answer)).toEqual([
      ["중국 값 | 위안/근", "2.50", "2.40 | ▼ 4.0%"],
      ["환율 | 1위안에", "190.00원", "200.00원 | ▲ 5.3%"],
      ["원화 값 | 원/kg", "950", "960 | ▲ 1.1%"],
    ]);
  });

  it("asks why it fell when it fell, and says when the rate only softened the fall", () => {
    const fx = [
      { rate_date: "2026-12-10", currency: "CNY" as const, krw: 198 },
      { rate_date: "2026-12-17", currency: "CNY" as const, krw: 200 },
    ];
    const q = find(ask(dashboard({ fx, jinxiangHistory: [quote("2026-12-10", 2.45, 2.55), quote("2026-12-17", 2.35, 2.45)] })), "why")!;
    expect(q.q).toBe("진샹 일반 혼급은 왜 내렸나요?");
    expect(q.answer.rest).toBe("중국 값은 4.0% 내렸지만 환율이 1.0% 올라 원화로는 덜 내렸습니다.");
  });
});

describe("whether 깐마늘 is dear", () => {
  const days = dateRange("2026-01-01", "2026-12-17").slice(-150);
  const year = (n: number, now: number): AskExtra => {
    const own = days.slice(-n);
    // 1001, 1002, … and today's own price last
    return { ...NO_EXTRA, atDays: own.map(full), atDaily: own.map((d, i) => trade(d, i === n - 1 ? now : 1001 + i)) };
  };
  it("splits the year's trading days in three equal parts by price", () => {
    const say = (now: number) => find(ask(dashboard(), year(150, now)), "dear")!.answer;
    expect(say(1001.5 + 99).first).toBe("지난 1년 가운데 비싼 편입니다."); // 100 of 150 days were cheaper
    expect(say(1001.5 + 98).first).toBe("지난 1년 가운데 중간쯤입니다.");
    expect(say(1001.5 + 49).first).toBe("지난 1년 가운데 중간쯤입니다.");
    expect(say(1001.5 + 48).first).toBe("지난 1년 가운데 싼 편입니다.");
    expect(say(1001.5 + 99).rest).toContain("저장된 자료는");
    expect(say(1001.5 + 99).rest).toContain("거래가 있던 150일 가운데 지금보다 쌌던 날이 100일, 비쌌던 날이 49일입니다.");
  });
  it("is not asked with under 150 days of prices", () => {
    expect(find(ask(dashboard(), year(149, 1000)), "dear")).toBeUndefined();
  });
});

describe("a year ago", () => {
  it("takes the closest day up to 10 days before, with its date, and the difference from now", () => {
    const at = (then: string): AskExtra => ({ ...NO_EXTRA, atDays: [full(then), full("2026-12-17")], atDaily: [trade(then, 5000), trade("2026-12-17", 5500)] });
    const q = find(ask(dashboard(), at("2025-12-07")), "lyat")!;
    expect(text(q.answer)).toBe("작년 12월 7일(일)에는 1kg에 5,000원이었습니다. 지금은 5,500원으로, 그때보다 10.0% 높습니다.");
    expect(cells(q.answer)).toEqual([
      ["2025년 12월 7일(일)", "5,000", ""],
      ["2026년 12월 17일(목)", "5,500", "▲ 10.0%"],
    ]);
    expect(find(ask(dashboard(), at("2025-12-06")), "lyat")).toBeUndefined();
  });
});

describe("late sources", () => {
  const late = dashboard({
    china: [quote("2026-12-17", 2.35, 2.45)],
    atDays: [full("2026-12-15")],
    atDaily: [trade("2026-12-15", 5500)],
  });
  it("puts the question about a source that owes two weekdays first, with the days it owes", () => {
    const qs = ask(late);
    const q = find(qs, "late:at")!;
    expect(q.q).toBe("국내 도매시장 값은 왜 아직 없나요?");
    expect(curious(qs)[0].key).toBe("late:at");
    expect(cells(q.answer)).toEqual([
      ["12월 15일(화)", "받았습니다"],
      ["12월 16일(수)", "기다리고 있습니다"],
      ["12월 17일(목)", "기다리고 있습니다"],
    ]);
    expect(text(q.answer)).toContain("자동으로 다시 조회합니다");
    expect(text(q.answer)).not.toMatch(/고장|점검|멈췄|오류/);
  });
  it("leaves out the question about waiting values when everything is in", () => {
    expect(find(ask(late), "late")!.q).toBe("왜 어떤 값은 12월 15일(화) 것인가요?");
    const { first, evidence } = find(ask(late), "late")!.answer;
    expect(first).toBe(`${evidence!.rows.length}가지 값이 새 자료를 기다리고 있습니다.`);
    const view = { ...buildDashboard(late), waiting: [], late: [] } satisfies DashboardView;
    const keys = fixedQuestions(late, view, NO_EXTRA).map((q) => q.key);
    expect(keys).not.toContain("late");
    expect(keys).not.toContain("late:at");
  });
});

describe("customs questions", () => {
  const months = ["2025-09", "2025-10", "2025-11", "2026-09", "2026-10", "2026-11"].map((ym) => ({ ym, confirmed: true }));
  const totals = [["2025-09", 1_000_000], ["2025-10", 2_000_000], ["2025-11", 4_000_000], ["2026-09", 1_100_000], ["2026-10", 1_000_000], ["2026-11", 3_000_000]].map(([ym, kg]) => ({ ym: String(ym), weight_kg: Number(kg) }));
  it("gives the last three confirmed months against a year before", () => {
    const q = find(ask(dashboard({ customsMonths: months }), { ...NO_EXTRA, totals }), "imp")!;
    expect(text(q.answer)).toBe("11월에 3,000톤이 들어왔습니다. 1년 전 같은 달보다 25.0% 줄었습니다.");
    expect(cells(q.answer)).toEqual([
      ["2026년 11월", "3,000", "▼ 25.0%"],
      ["2026년 10월", "1,000", "▼ 50.0%"],
      ["2026년 9월", "1,100", "▲ 10.0%"],
    ]);
  });
  it("says when this month's figures come, and which month is out", () => {
    const q = find(ask(dashboard({ customsMonths: months })), "when")!;
    expect(text(q.answer)).toBe("1월 15일쯤 나옵니다. 관세청이 매달 15일쯤 지난달 자료를 확정합니다. 지금은 11월 자료까지 나와 있습니다.");
  });
});

describe("the whole list on a full set of rows", () => {
  let input: DashboardInput;
  let view: DashboardView;
  let extra: AskExtra;
  beforeAll(async () => {
    const db = fakeDb(fixtureTables());
    input = await loadDashboard(db, { cmp: "w1", ym: null, country: null }, FIXTURE_NOW);
    extra = await loadAskExtra(db, input);
    view = buildDashboard(input);
  });

  it("drops what the day's rows cannot answer and keeps the rest in three groups", () => {
    const qs = fixedQuestions(input, view, extra);
    expect(qs.map((q) => `${q.group}:${q.key}`)).toEqual([
      "지금 값:late:at",
      "지금 값:why",
      "지금 값:dear",
      "지금 값:late",
      "지금 값:two",
      "지난 값:lyat",
      "지난 값:imp", // no 진샹 quotes a year ago, so no lyjx
      "지난 값:when",
      "뜻과 계산:grade",
      "뜻과 계산:krw",
      "뜻과 계산:src",
      "뜻과 계산:how",
    ]);
    expect(curious(qs).map((q) => q.key)).toEqual(["late:at", "why", "lyat"]);
    expect(curious(qs.filter((q) => q.key !== "lyat" && q.key !== "late:at")).map((q) => q.key)).toEqual(["why", "dear", "two"]);
  });

  it("answers in four sentences or fewer and offers two or three questions that are on the list", () => {
    const qs = fixedQuestions(input, view, extra);
    for (const { key, answer } of qs) {
      expect(sentences(text(answer)).length, key).toBeLessThanOrEqual(4);
      expect(answer.next.length, key).toBeGreaterThanOrEqual(2);
      expect(answer.next.length, key).toBeLessThanOrEqual(3);
      for (const n of answer.next) expect(qs.map((q) => q.q)).toContain(n);
    }
  });

  it("shows the same figures as the morning screen on the same day", () => {
    const qs = fixedQuestions(input, view, extra);
    const last = (key: string, row: number, col: number) => find(qs, key)!.answer.evidence!.rows[row].cells[col].text;
    const kpi = (name: string) => view.daily.kpis.find((k) => k.name === name)!;
    expect(last("why", 2, 2)).toBe(kpi("진샹 일반 혼급").value);
    expect(last("two", 0, 2)).toBe(kpi("깐마늘 도매가").value);
    expect(last("lyat", 1, 1)).toBe(kpi("깐마늘 도매가").value);
    expect(last("imp", 0, 1)).toBe(view.monthly.kpis[2].value);
    const grade = view.china[0].grades.ybhj;
    expect(last("krw", 3, 1)).toBe(`${grade.kind === "price" ? grade.krwPerKg!.toLocaleString("ko-KR") : ""}원`);
  });

  it("never counts a partly collected day", () => {
    const dear = find(fixedQuestions(input, view, extra), "dear")!.answer;
    expect(JSON.stringify(dear)).not.toContain("19,999");
    expect(addDays("2026-12-17", -2)).toBe(view.at.date);
  });
});
