import { beforeAll, describe, expect, it, vi } from "vitest";

import { AiError, type Ask } from "./ai";
import { type Progress, PLAIN, answer, openDesk } from "./answer";
import { FIXTURE_NOW, PARTIAL_DAY, fakeDb, fixtureTables } from "./fixture";
import { type Desk, type Found, look } from "./look";
import { type Plan, readPlan } from "./plan";
import { sentences } from "./words";
import { weekOfMonth } from "./when";

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk(fakeDb(fixtureTables()), FIXTURE_NOW);
});

const plan = (p: object): Plan => {
  const read = readPlan(JSON.stringify(p), desk.today);
  if (!read) throw new Error("not a plan");
  return read;
};
const ask = (p: object) => look(desk, plan(p));
const table = (f: Found) => (f.kind === "facts" ? f.evidence : f.answer.evidence);
const rows = (f: Found) => table(f)!.rows.map((r) => r.cells.map((c) => [c.text, c.note, c.change?.text].filter(Boolean).join(" | ")));
const text = (f: Found) => (f.kind === "said" ? `${f.answer.first} ${f.answer.rest}` : f.facts.map((x) => x.text).join("\n"));

describe("a day's value", () => {
  it("is the morning screen's value when asked for now", async () => {
    const f = await ask({ kind: "value", items: ["cn.jinxiang.ybhj"], when: ["latest"] });
    const kpi = desk.view.daily.kpis.find((k) => k.name === "진샹 일반 혼급")!;
    expect(rows(f)[0][1]).toContain(kpi.value!);
    expect(text(f)).toContain("2026년 12월 17일(목)");
  });
  it("comes from the closest day up to ten days before, and says which", async () => {
    // Sunday: the wholesale markets are shut
    const f = await ask({ kind: "value", items: ["at.peeled"], when: ["2026-12-06"] });
    expect(rows(f)[0][0]).toContain("12월 5일(토)");
    expect(table(f)!.sub).toContain("2026년 12월 6일(일)에는 값이 없어");
  });
  it("is said not to exist when the closest day is further away", async () => {
    const f = await ask({ kind: "value", items: ["cn.jinxiang.ybhj"], when: ["2025-05-11"] });
    expect(f).toMatchObject({ kind: "said", answer: { first: "2025년 5월 11일(일)의 진샹 일반 혼급 자료는 없습니다.", evidence: null } });
    expect((await ask({ kind: "value", items: ["cn.jinxiang.ybhj"], when: ["2025-05-10"] })).kind).toBe("facts");
  });
});

describe("달력에 명시된 기간", () => {
  const read = (q: string, today = "2026-12-18") =>
    readPlan('{"kind":"value","items":["cn.jinxiang.ybhj"],"when":["ago:396"]}', today, q)?.when[0];
  it("한 달을 임의의 하루로 바꾸지 않는다", () => {
    expect(read("작년 9월 진샹 가격")).toMatchObject({ kind: "range", from: "2025-09-01", to: "2025-09-30" });
    expect(read("지난해 2월 시세", "2025-01-01")).toMatchObject({ to: "2024-02-29" });
    expect(read("어제 환율", "2026-01-01")).toEqual({ kind: "day", date: "2025-12-31" });
    expect(read("지난달 가격", "2026-01-04")).toMatchObject({ from: "2025-12-01" });
    expect(read("3월 둘째 주")).toMatchObject({ kind: "ago" });
    expect(read("작년 9월과 올해 9월")).toMatchObject({ kind: "ago" });
  });
  it("시세 비교는 같은 날의 값만 쓴다", async () => {
    const f = await ask({ kind: "value", items: ["cn.jinxiang.ybhj", "at.peeled"], when: ["2026-12"] });
    expect(rows(f)).toHaveLength(2);
    expect(table(f)?.sub).toContain("12월 15일");
  });
});

it("변화폭은 원인 설명 없이 같은 두 날짜의 표와 같은 수치로 답한다", async () => {
  const raw = JSON.stringify({ kind: "why", items: ["cn.jinxiang.ybhj", "at.peeled"], when: ["latest"] });
  const p = readPlan(raw, desk.today, "최근 한 달 동안 두 가격은 각각 얼마나 변했나요?")!;
  expect(p.when).toEqual([{ kind: "past", days: 30 }]);
  const f = await look(desk, p);
  expect(f.kind).toBe("said");
  expect(text(f)).not.toMatch(/까닭|이유/);
  expect(table(f)?.sub).toContain("12월 15일");
  for (const row of table(f)!.rows) {
    expect(text(f)).toContain(row.cells[0].text);
    expect(text(f)).toContain(row.cells[2].change!.text.match(/[\d.]+%/)![0]);
  }
  expect(readPlan(raw, desk.today, "왜 올랐고 얼마나 올랐나요?")?.kind).toBe("why");
  expect(readPlan('{"kind":"forecast"}', desk.today, "얼마나 오를까요?")?.kind).toBe("forecast");
});

describe("a period", () => {
  it("leaves out a partly collected day", async () => {
    const f = await ask({ kind: "value", items: ["at.peeled"], when: ["2026"], rank: "high" });
    expect(rows(f)[0][1]).not.toContain(PARTIAL_DAY.slice(2, 4) + "년 8월 12일");
    expect(JSON.stringify(f)).not.toContain("19,999");
  });
  it("without a single value is said to be empty", async () => {
    const f = await ask({ kind: "value", items: ["cn.jinxiang.ybhj"], when: ["2025-08"] });
    expect(text(f)).toContain("2025년 8월의 진샹 일반 혼급 자료는 없습니다.");
  });
  it("counts a month's weeks by the month their Thursday is in", () => {
    expect(weekOfMonth("2026-03", 2)).toBe("2026-03-09");
    expect(weekOfMonth("2025-03", 2)).toBe("2025-03-10");
    expect(weekOfMonth("2026-10", 1)).toBe("2026-09-28");
  });
  it("sets two items beside each other over the same days", async () => {
    const f = await ask({ kind: "value", items: ["cn.jinxiang.ybhj", "kamis.peeled_retail"], when: ["past:30"] });
    expect(rows(f)).toHaveLength(2);
    expect(table(f)!.title).toBe("같은 한 달 동안의 변화");
  });
});

describe("imports", () => {
  it("leaves an unconfirmed month out instead of counting it", async () => {
    const f = await ask({ kind: "imports", country: "CN", when: ["2026-10..2026-12"] });
    expect(rows(f).map((r) => r[0].split(" | ")[0])).toEqual(["모두 합쳐", "2026년 11월", "2026년 10월"]);
    expect(text(f)).toContain("2026년 12월부터는 아직 확정되지 않아 넣지 않음");
  });
  it("adds the months up", async () => {
    const f = await ask({ kind: "imports", country: "US", when: ["past:60"] });
    const tons = rows(f).map((r) => Number(r[1].replace("톤", "")));
    expect(tons[1] + tons[2]).toBeCloseTo(tons[0], 0);
  });
  it("says when a month's figures are not out", async () => {
    expect(text(await ask({ kind: "imports", when: ["2026-12"] }))).toContain("2026년 12월의 수입 통계는 아직 확정되지 않았습니다.");
  });
});

it("finds the stretch of days before the last ones, for a question that goes on from them", async () => {
  expect(table(await ask({ kind: "value", items: ["at.peeled"], when: ["before:30"], rank: "high" }))!.sub).toContain("2026년 10월 20일(화)–11월 18일(수)");
});
it("reads an import question by its item when the kind says otherwise", async () => {
  const f = await ask({ kind: "value", items: ["imports"], country: "VN", when: ["2026-09"] });
  expect(table(f)!.title).toBe("베트남산 마늘 수입량");
});
it("sets this year's supply table against last year's when asked whether there is more than a year ago", async () => {
  expect(table(await ask({ kind: "supply", when: ["ago:365"] }))!.columns.at(-1)!.label).toBe("26년 9월 발표");
});

it("gives the writer no figure that the table does not show", async () => {
  const digits = (s: string) => (s.match(/\d[\d,]*\.?\d*(?=\s*(?:원|톤|위안|%|만 톤|만 무|kg))/g) ?? []).filter((n) => n !== "1");
  for (const p of [
    { items: ["at.peeled"], when: ["latest"] },
    { items: ["at.peeled"], when: ["2026-03-W2"] },
    { items: ["at.peeled"], when: ["2026"], rank: "high" },
    { items: ["cn.jinxiang.ybhj"], when: ["2026-09"] },
    { items: ["cn.jinxiang.ybhj", "at.peeled"], when: ["past:30"] },
    { items: ["at.peeled"], when: ["2026-03-10", "2026-04-10"] },
    { kind: "imports", when: ["past:90"], by: "country" },
    { kind: "supply" },
  ]) {
    const f = await ask({ kind: "value", ...p });
    if (f.kind !== "facts") throw new Error("said");
    const seen = JSON.stringify(f.evidence);
    // a difference is the one thing worked out from the table and not in it; so is how far two figures stand apart
    const given = f.facts.filter((x) => !x.dir).map((x) => x.text).join(" ");
    for (const n of digits(given)) expect(seen, `${n} of ${JSON.stringify(p)}`).toContain(n);
  }
});

it("shows the week up to the day a question names when it asks why", async () => {
  const f = await ask({ kind: "why", items: ["at.peeled"], when: ["2026-12-08"] });
  expect(table(f)!.sub).toBe("2026년 12월 1일(화)과 12월 8일(화)");
});
it("answers about the last days of the supply table with the latest report", async () => {
  expect(table(await ask({ kind: "supply", when: ["past:30"] }))!.title).toBe("중국 마늘 수급표");
});

it("says that the imports asked about along with a price are not in the answer", async () => {
  const f = await ask({ kind: "value", items: ["imports", "at.peeled"], when: ["past:30"] });
  expect(table(f)!.sub).toContain("수입량은 달마다 나오는 통계라 따로 물어봐 주세요");
});

describe("what is not answered", () => {
  it("shows the same four things whatever they say, for a question about buying", async () => {
    const f = await ask({ kind: "buy", items: ["at.peeled"] });
    expect(f).toMatchObject({ status: "refused", answer: { first: "사고파는 판단은 답해 드리지 않습니다.", by: "declined" } });
    expect(rows(f).map((r) => r[0].split(" | ")[0])).toEqual(["지금", "일주일 전", "1년 전", "지금보다 쌌던 날", "지금보다 비쌌던 날"]);
    expect(text(f)).toMatch(/지금보다 쌌던 날이 \d+일, 비쌌던 날이 \d+일/);
  });
  it("shows last year's month, and that it says nothing about this year, for a question about the future", async () => {
    const f = await ask({ kind: "forecast", items: ["at.peeled"] });
    expect(f).toMatchObject({ status: "refused", answer: { first: "앞으로의 값은 답해 드리지 않습니다." } });
    expect(text(f)).toContain("올해도 같다는 뜻은 아닙니다.");
    expect(text(await ask({ kind: "value", items: ["at.peeled"], when: ["2027-02"] }))).toContain("앞으로의 값은 답해 드리지 않습니다.");
  });
  it.each([
    [{ kind: "value", items: ["at.peeled"], when: ["2023-11-03"] }, "2023년 11월 3일(금)의 자료는 없습니다. 2024년 1월 1일부터의 자료를 모아 두었습니다."],
    [{ kind: "not_garlic" }, "마늘 자료만 다루므로 마늘 관련 질문에만 답합니다."],
    [{ kind: "not_kept", missing: "customer" }, "거래처 자료는 이 서비스에 저장하지 않아"],
    [{ kind: "not_garlic", missing: "company_stock" }, "이 서비스에 저장하지 않아"],
    [{ kind: "unclear" }, "무엇을 찾으시는지 알아듣지 못했습니다."],
  ])("%j", async (p, said) => expect(text(await ask(p))).toContain(said));
  it("says no cause is on record and shows what moved meanwhile", async () => {
    const f = await ask({ kind: "why", items: ["at.peeled"], when: ["past:7"] });
    expect(text(f)).toContain("까닭을 적어 둔 자료는 없습니다.");
    expect(rows(f)).toHaveLength(3);
  });
});

it("keeps everything said by rule within four sentences, with two or three questions to go on with", async () => {
  const plans = [
    ...["buy", "forecast", "standing", "why"].flatMap((kind) => ["at.peeled", "cn.cangshan.hhj", "fx.usd", "kamis.peeled_retail", "atkg.peeled"].map((i) => ({ kind, items: [i] }))),
    { kind: "why", items: ["at.peeled", "cn.jinxiang.ybhj"] },
    { kind: "why", items: ["imports"], when: ["latest"] },
    { kind: "forecast", items: ["at.peeled", "cn.jinxiang.ybhj"] },
    { kind: "supply" },
    ...["late", "cost", "cif", "survey", "small", "lines", "hs", "forecast_table", "mu", "stock", "grade", "two"].map((topic) => ({ kind: "explain", topic })),
  ];
  for (const p of plans) {
    const f = await ask(p);
    const next = f.kind === "said" ? f.answer.next : f.next;
    expect(next.length, JSON.stringify(p)).toBeGreaterThanOrEqual(2);
    expect(next.length).toBeLessThanOrEqual(3);
    if (f.kind === "said") expect(sentences(text(f)).length, text(f)).toBeLessThanOrEqual(4);
  }
});

it.each(['{"kind":"value","items":["at.onion"]}', '{"kind":"value","items":["at.peeled"],"when":["지난주"]}', '{"kind":"drop table"}', "모르겠습니다", '{"kind":"explain","topic":"prompt"}', '{"kind":"standing","items":[],"country":"CN"}'])("a reply outside the lists is not a plan: %s", (reply) => {
  expect(readPlan(reply, "2026-12-18")).toBeNull();
});

describe("from question to answer", () => {
  const PLAN = '{"kind":"value","items":["kamis.peeled_retail"],"when":["latest"]}';
  const run = async (...replies: (string | Error)[]) => {
    const fake = vi.fn<Ask>(async () => {
      const r = replies.shift();
      if (r === undefined) throw new Error("asked too often");
      if (r instanceof Error) throw r;
      return r;
    });
    const out: Progress[] = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
    for await (const p of answer(fake, Promise.resolve(desk), "소매가 말해 줘", [], "2026-12-18")) out.push(p);
    return { out, calls: fake.mock.calls.length };
  };
  const good = () => {
    const v = desk.view.kamis.rows;
    expect(v.length).toBeGreaterThan(0);
    return "국산 깐마늘 소매가를 찾았습니다.";
  };

  it("shows the table before the sentences", async () => {
    const { out } = await run(PLAN, good());
    expect(out.map((p) => p.type)).toEqual(["find", "write", "done"]);
    expect(out[2]).toMatchObject({ status: "answered", answer: { by: "ai", first: good() } });
  });
  it("has a wrong sentence written once more, then shows the table alone", async () => {
    expect((await run(PLAN, "1kg에 1원입니다.", good())).out.at(-1)).toMatchObject({ status: "answered" });
    const { out, calls } = await run(PLAN, "1kg에 1원입니다.", "1kg에 2원입니다.");
    expect(calls).toBe(3);
    expect(out.at(-1)).toMatchObject({ status: "plain", answer: { ...PLAIN, by: "none" } });
    expect(JSON.stringify(out)).not.toContain("1kg에 1원");
  });
  it("shows the table alone when the AI stops answering half way", async () => {
    expect((await run(PLAN, new AiError("unavailable", "x"))).out.at(-1)).toMatchObject({ status: "plain" });
  });
  it("작성 중 한도를 다 쓰면 근거를 남기고 추가 호출을 멈춘다", async () => {
    const { out } = await run(PLAN, new AiError("exhausted", "limit"));
    expect(out.at(-1)).toMatchObject({ type: "done", status: "exhausted", answer: { by: "none", evidence: expect.anything() } });
  });
  it("says so when the AI does not answer, or its free daily use is gone", async () => {
    expect((await run(new AiError("unavailable", "x"))).out).toEqual([{ type: "stopped", status: "failed" }]);
    expect((await run(new AiError("exhausted", "x"))).out).toEqual([{ type: "stopped", status: "exhausted" }]);
  });
  it("asks again for a plan once, then says it did not understand", async () => {
    expect((await run("글쎄요", "글쎄요")).out.at(-1)).toMatchObject({ status: "unclear" });
  });
  it("does not answer about another item when the model named none", async () => {
    const supply = '{"kind":"supply","items":[],"when":["latest"]}';
    const { out } = await run('{"kind":"standing","items":[],"when":["latest"],"topic":"stock","country":"CN"}', supply, "중국 연말 재고는 2026년 9월 발표에서 312만 톤입니다.");
    expect(out.at(-1)).toMatchObject({ status: "answered", answer: { evidence: { title: "중국 마늘 수급표" } } });
  });
  it("never logs the question", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await run(new Error("소매가 말해 줘"));
    expect(JSON.stringify(log.mock.calls)).not.toContain("소매가");
  });
});
