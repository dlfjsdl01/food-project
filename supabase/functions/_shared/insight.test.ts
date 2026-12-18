import { describe, expect, it } from "vitest";

import { type InsightRows, type InsightText, buildFacts, checkInsight, fallbackInsight, usedFacts } from "./insight.ts";

// Published figures around 2026-12-17: 진샹 일반 혼급 and 한국은행 원/위안.
const ROWS: InsightRows = {
  date: "2026-12-17",
  china: [
    { date: "2026-12-10", low: 1.66, high: 1.72 },
    { date: "2026-12-16", low: 1.6, high: 1.65 },
    { date: "2026-12-17", low: 1.59, high: 1.65 },
  ],
  fx: [
    { date: "2026-12-10", krw: 197.62 },
    { date: "2026-12-16", krw: 199.48 },
    { date: "2026-12-17", krw: 200.82 },
  ],
  wholesale: [
    { date: "2026-12-10", kg: 100_000, krw: 800_000_000 },
    { date: "2026-12-16", kg: 100_000, krw: 820_000_000 },
    { date: "2026-12-17", kg: 95_000, krw: 798_000_000 },
  ],
  retail: [],
  imports: { ym: "2026-11", peeled: { kg: 1000, usd: 2530 }, peeledLastYear: { kg: 1000, usd: 2300 }, totalKg: 5_000_000, totalKgLastYear: 4_000_000 },
  supply: { meeting: "2026-09", forecast_year: 2026, production: 1645, opening_stock: 297, closing_stock: 337 },
};
const facts = buildFacts(ROWS);
const line = (key: string) => facts.find((f) => f.key === key)?.text ?? "";

const GOOD: InsightText = {
  headline: "산지 값은 내렸지만 환율이 올라 원가는 덜 내렸습니다.",
  points: [
    { change: "일주일 사이 진샹 산지 값은 4.1% 내렸고, 환율은 1.6% 올랐습니다.", meaning: "원화로 바꾼 원가는 2.6%만 내려, 산지 값이 내린 만큼 들여오는 값이 싸지지 않을 수 있습니다." },
    { change: "국산 깐마늘 도매가는 일주일 전보다 5.0% 올라 1kg에 8,400원입니다.", meaning: "국내에서 받는 값이 오르는 쪽이라 원가와의 차이가 벌어질 수 있습니다." },
  ],
};
const headline = (text: string): InsightText => ({ ...GOOD, headline: text });

describe("insight facts", () => {
  it("gives the week's origin price change in 위안 and, with the exchange rate, in 원", () => {
    expect(line("origin.week")).toContain("4.1% 내림");
    expect(line("cost.week")).toContain("2.6% 내림");
    expect(line("cost.week")).toContain("668원");
    expect(line("cost.week")).toContain("651원");
    expect(line("fx.week")).toContain("1.6% 오름");
  });

  it("says which month or meeting a monthly or quarterly figure is from", () => {
    expect(line("importPrice.year")).toContain("11월");
    expect(line("stock.year")).toContain("2026년 9월");
  });

  it("leaves out what was not collected", () => {
    const none = buildFacts({ ...ROWS, china: [], wholesale: [], imports: null, supply: null });
    expect(none.map((f) => f.key)).toEqual(["fx.day", "fx.week"]);
  });
});

describe("insight checks", () => {
  it("lets through text that matches the facts", () => {
    expect(checkInsight(GOOD, facts)).toEqual([]);
  });

  it.each([
    ["a number we did not give", "산지 값이 3.9% 내렸습니다."],
    ["a given number with another unit", "산지 값이 651위안입니다."],
    ["the opposite direction of a percentage", "일주일 사이 산지 값이 4.1% 올랐습니다."],
    ["the opposite direction without a number", "일주일 사이 환율이 내렸습니다."],
    ["buying advice", "지금이 사 두기 좋은 때입니다."],
    ["selling advice", "재고는 서둘러 파는 편이 낫습니다."],
    ["a forecast of the price", "다음 주 산지 값은 더 내릴 전망입니다."],
    ["a monthly figure without its month", "깐마늘 수입 단가가 10.0% 올랐습니다."],
    ["an English word", "환율이 산지 값 하락을 offset하여 원가가 덜 내렸습니다."],
    ["a Chinese word", "산지 값 하락을 환율이 抵消했습니다."],
  ])("refuses %s", (_, text) => {
    expect(checkInsight(headline(text), facts)).not.toEqual([]);
  });

  it("does not mistake 마늘 or 오늘 for a rise", () => {
    expect(checkInsight(headline("오늘 마늘 산지 값은 일주일 사이 4.1% 내렸습니다."), facts)).toEqual([]);
  });

  it("refuses old data used without its date", () => {
    const late = buildFacts({ ...ROWS, date: "2026-12-18" });
    expect(checkInsight(headline("진샹 산지 값은 일주일 사이 4.1% 내렸습니다."), late)).not.toEqual([]);
    expect(checkInsight({ headline: "12월 17일 진샹 산지 값은 일주일 전보다 4.1% 내렸습니다.", points: [GOOD.points[1], GOOD.points[1]].map(() => ({ change: "국산 깐마늘 값은 12월 17일 자료까지 들어왔습니다.", meaning: "국내에서 받는 값은 크게 달라지지 않았습니다." })) }, late)).toEqual([]);
  });

  it("refuses an empty or misshapen answer", () => {
    expect(checkInsight({ headline: "", points: [] }, facts)).not.toEqual([]);
    expect(checkInsight({ headline: "좋습니다." } as unknown as InsightText, facts)).not.toEqual([]);
  });
});

describe("default sentence", () => {
  it("is written from the facts and passes the same checks", () => {
    const text = fallbackInsight(facts)!;
    expect(text.headline).toBe("진샹 일반 혼급은 1kg에 651원입니다. 일주일 전보다 원화로 2.6% 내렸습니다.");
    expect(fallbackInsight([])).toBeNull();
  });
});

describe("facts a text quotes", () => {
  it("keeps the lines whose figures appear in the text", () => {
    expect(Object.keys(usedFacts(GOOD, facts)).sort()).toEqual(["cost.week", "fx.week", "origin.week", "wholesale.week"]);
  });
});

describe("review repairs", () => {
  const fx = (dates: string[]): InsightRows => ({ date: dates.at(-1)!, china: [], fx: dates.map((date, i) => ({ date, krw: 200 + i * 10 })), wholesale: [], retail: [], imports: null, supply: null });

  it("does not call a price from before a long gap a day or a week old", () => {
    expect(buildFacts(fx(["2026-12-03", "2026-12-17"]))).toEqual([]);
    // Friday to Monday is still "the day before"
    expect(buildFacts(fx(["2026-12-11", "2026-12-14"])).map((f) => f.key)).toEqual(["fx.day"]);
  });

  const say = (change: string) => checkInsight({ ...GOOD, points: [{ ...GOOD.points[0], change }, GOOD.points[1]] }, facts);

  it.each(["일주일 사이 들여오는 원가가 4.1% 내렸습니다.", "하루 사이 들여오는 원가가 2.6% 내렸습니다.", "일주일 사이 환율은 내린 반면 산지 값은 올랐습니다."])("refuses another item's or period's figure, and a reversed contrast: %s", (text) => {
    expect(say(text)).not.toEqual([]);
  });

  it.each([
    "일주일 사이 들여오는 원가는 2.6% 내렸습니다.",
    "일주일 사이 산지 값이 4.1% 내렸지만 환율이 1.6% 오르면서 원가는 2.6%만 내렸습니다.",
    "일주일 사이 원가는 4.1% 내린 산지 값보다 덜 내렸습니다.",
    "일주일 사이 산지 값은 내린 반면 환율은 올랐습니다.",
  ])("accepts figures credited to their own item: %s", (text) => {
    expect(say(text)).toEqual([]);
  });
});
