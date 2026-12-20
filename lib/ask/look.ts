// Looks up what a plan asks for, as the person asking, and draws the evidence
// table. What can be said by rule is said here; the rest goes on as facts.

import type { SupabaseClient } from "@supabase/supabase-js";

import { fmt, importWeight, md, subjectParticle, topicParticle, ymLabel, ymd, ymdShort } from "@/lib/dashboard/format";
import { all } from "@/lib/dashboard/load";
import { type CustomsRow, type DashboardInput, type DashboardView, baseline, importMonths, moved } from "@/lib/dashboard/model";
import { HS_CODES, RECORD_START } from "@/supabase/functions/_shared/catalog.ts";
import { addDays, addMonths, monthOf, monthRange } from "@/supabase/functions/_shared/kst.ts";

import { type Explanation, explanations } from "./explain";
import { type FixedQuestion, SOURCE, standing, whyDraft } from "./fixed";
import { type DayPoint, type Item, itemOf } from "./items";
import type { Plan } from "./plan";
import type { Answer, Evidence, EvidenceCell } from "./types";
import { type When, monthsOf } from "./when";
import { monthOnly, pctOf, won } from "./words";
import type { Fact } from "./write";

export type Desk = { db: SupabaseClient; today: string; input: DashboardInput; view: DashboardView; fixed: FixedQuestion[] };
export type Found =
  | { kind: "said"; answer: Answer; status: "answered" | "refused" | "unclear" }
  | { kind: "facts"; evidence: Evidence; facts: Fact[]; next: string[] };

const c = (text: string, more: Omit<EvidenceCell, "text"> = {}): EvidenceCell => ({ text, ...more });
const strong = (text: string, more: Omit<EvidenceCell, "text"> = {}): EvidenceCell => ({ text, strong: true, ...more });
const NONE = c("자료 없음");

/** How far back the closest day may be for a day without a value, as on the morning screen. */
const NEAR_DAYS = 10;
const MAX_DAILY_ROWS = 7;
const MAX_MONTH_ROWS = 12;

const num = (i: Item, v: number) => fmt(v, i.digits);
const said = (i: Item, v: number) => `${i.say.before}${num(i, v)}${i.say.after}`;
const unit = (i: Item) => (i.unit === "원" ? i.say.before.trim() : i.unit);
const did = (dir: string) => (dir === "up" ? "올랐" : "내렸");

/** How an item's large and small values are called. */
const sizes = (i: Item) =>
  i.code.startsWith("atkg")
    ? { high: "많은", low: "적은", wasHigh: "많았던", wasLow: "적었던" }
    : i.code.startsWith("fx")
      ? { high: "높은", low: "낮은", wasHigh: "높았던", wasLow: "낮았던" }
      : { high: "비싼", low: "싼", wasHigh: "비쌌던", wasLow: "쌌던" };

function nextOf(desk: Desk, ...keys: string[]): string[] {
  const found = [...keys, "why", "lyat", "src", "grade"].flatMap((k) => desk.fixed.find((q) => q.key === k)?.q ?? []);
  return [...new Set(found)].slice(0, 3);
}
const keysFor = (i: Item | null): string[] => (!i || i.go?.section === "china" ? ["why", "lyjx", "krw"] : i.code.startsWith("fx") ? ["why", "krw"] : ["dear", "lyat", "two"]);

const say = (desk: Desk, status: "answered" | "refused" | "unclear", first: string, rest: string, next: string[], evidence: Evidence | null = null): Found => ({
  kind: "said",
  status,
  answer: { first, rest, evidence, next: nextOf(desk, ...next), by: status === "answered" ? "code" : "declined" },
});

export async function look(desk: Desk, plan: Plan): Promise<Found> {
  const items = plan.items.flatMap((code) => itemOf(code) ?? []);
  switch (plan.kind) {
    case "not_garlic":
      return say(desk, "refused", "마늘 자료만 다루므로 마늘 관련 질문에만 답합니다.", "마늘 시세와 수입량, 중국 수급 자료를 물어봐 주세요.", ["dear", "imp"]);
    case "not_kept":
      return say(desk, "refused", NOT_KEPT_SAYS[plan.kept], "중국 산지 값과 수입 통계, 국내 도·소매 값은 찾아 드릴 수 있습니다.", ["lyjx", "imp", "why"]);
    case "unclear":
      return notUnderstood(desk);
    case "explain":
      return explain(desk, plan.topic!);
    case "supply":
      return supply(desk, plan.when);
    case "imports":
      return imports(desk, plan);
    case "buy":
      return buy(desk, items[0] ?? itemOf("cn.jinxiang.ybhj")!);
    case "forecast":
      return forecast(desk, items.length ? items : [itemOf("at.peeled")!]);
    case "standing":
      return stand(desk, items[0] ?? itemOf("at.peeled")!);
    case "why":
      return why(desk, plan, items);
    case "value":
      if (!items.length) return notUnderstood(desk);
      return plan.items.includes("imports") ? withoutImports(desk, await values(desk, items, plan)) : values(desk, items, plan);
  }
}

/** Imports come by the month and do not go in a table of daily values; the reader is told so. */
function withoutImports(desk: Desk, found: Found): Found {
  if (found.kind === "said") return found;
  const note = "수입량은 달마다 나오는 통계라 따로 물어봐 주세요";
  return { ...found, evidence: { ...found.evidence, sub: [found.evidence.sub, note].filter(Boolean).join(". ") }, next: nextOf(desk, "imp", "when") };
}

const NOT_KEPT_SAYS: Record<Plan["kept"], string> = {
  purchase: "회사 매입가는 이 서비스에 저장하지 않아 견줄 수 없습니다.",
  company_stock: "회사 재고는 이 서비스에 저장하지 않아 답할 수 없습니다.",
  customer: "거래처 자료는 이 서비스에 저장하지 않아 답할 수 없습니다.",
  other: "그 자료는 갖고 있지 않아 답할 수 없습니다.",
};

export const notUnderstood = (desk: Desk): Found =>
  say(desk, "unclear", "무엇을 찾으시는지 알아듣지 못했습니다.", "‘깐마늘 도매가’처럼 품목을, ‘작년 12월’처럼 때를 넣어 다시 물어봐 주세요.", ["lyat", "imp", "why"]);

const beforeRecord = (desk: Desk, label: string) => say(desk, "refused", `${label}의 자료는 없습니다.`, "2024년 1월 1일부터의 자료를 모아 두었습니다.", ["lyjx", "why", "lyat"]);

// ───────────── explanations ─────────────

const TERMS: Record<string, [keyof ReturnType<typeof explanations>, string]> = {
  cif: ["imports", "1kg 값에 들어 있는 것"],
  survey: ["domestic", "조사 없음"],
  small: ["domestic", "거래가 적은 품목"],
  lines: ["trend", "초록 선과 회색 점선"],
  hs: ["imports", "품목 이름"],
  forecast_table: ["supply", "전망"],
  mu: ["supply", "만 무"],
  stock: ["supply", "연말 재고"],
};

function explain(desk: Desk, topic: string): Found {
  if (topic === "cost") return cost(desk);
  const late = topic === "late" ? desk.fixed.find((q) => q.key === "late") : null;
  const ready = late ?? desk.fixed.find((q) => q.key === topic);
  if (ready) return { kind: "said", status: "answered", answer: ready.answer };
  if (topic === "late") return say(desk, "answered", "화면에서 대기 중인 자료는 없습니다.", "특정 날짜에 값이 없는 원인은 저장된 자료만으로 확인할 수 없습니다.", ["src", "when"]);
  const term = TERMS[topic];
  const found: Explanation | undefined = term && explanations(null)[term[0]].find((e) => e.term === term[1]);
  if (!found) return say(desk, "answered", "지금 있는 자료로는 답할 수 없습니다.", "자료가 들어오면 다시 물어봐 주세요.", ["src"]);
  const [first, ...rest] = found.text.split(/(?<=[.])\s+/);
  return say(desk, "answered", first, rest.join(" "), term[0] === "imports" ? ["when", "imp"] : term[0] === "domestic" ? ["two", "src"] : ["src", "grade"]);
}

/** What the import price and the wholesale price leave between them, and why that is not profit. */
function cost(desk: Desk): Found {
  const f = desk.view.imports.frozenCost;
  return say(
    desk,
    "answered",
    "두 값의 차이가 그대로 남는 돈은 아닙니다.",
    "수입 가격에는 관세, 통관비, 보관비, 국내 운송비가 들어 있지 않습니다. 아래 표에는 관세만 더했습니다.",
    ["when", "imp", "two"],
    f && {
      title: "중국산 냉동 마늘",
      sub: `${f.month}, 1kg 값`,
      columns: [{ label: "항목" }, { label: "원/kg" }],
      rows: [
        { cells: [c("수입 가격", { note: "운임과 보험료 포함" }), strong(fmt(f.price))] },
        { cells: [c("관세 27%"), c(fmt(f.duty))] },
        { cells: [c("관세까지 더한 값"), strong(fmt(f.total))], hit: true },
        { cells: [c("가락시장 거래가", { note: "수입 냉동 마늘" }), f.wholesale ? strong(fmt(f.wholesale.krwPerKg)) : NONE] },
      ],
      source: "수입 통계 (관세청), 도매시장 거래가 (aT)",
      go: { section: "imports", label: "한국 마늘 수입에서 보기" },
    },
  );
}

// ───────────── daily values ─────────────

/** The value the morning screen shows now, with the days before it. */
async function nowOf(desk: Desk, item: Item, reach: number) {
  const { date } = desk.input;
  const points = await item.load(desk.db, addDays(date, -item.fresh - reach - NEAR_DAYS), date);
  const now = points.at(-1);
  return { points, now: now && now.date >= addDays(date, -item.fresh) ? now : null };
}

const asked = (when: When, latest: string): { from: string; to: string } | null =>
  when.kind === "day" ? { from: when.date, to: when.date } : when.kind === "range" ? { from: when.from, to: when.to } : when.kind === "past" ? { from: addDays(latest, 1 - when.days), to: latest } : null;
const labelOf = (when: When) => (when.kind === "day" ? ymd(when.date) : when.kind === "range" ? when.label : when.kind === "past" ? `최근 ${when.days}일` : when.kind === "ago" ? agoLabel(when.days) : "지금");
const agoLabel = (days: number) => ({ 1: "하루 전", 7: "일주일 전", 30: "한 달 전", 365: "1년 전" })[days] ?? `${days}일 전`;
const spanLabel = (days: number) => ({ 1: "하루", 7: "일주일", 30: "한 달", 365: "1년" })[days] ?? `${days}일`;

async function values(desk: Desk, items: Item[], plan: Plan): Promise<Found> {
  const spans = plan.when.map((w) => asked(w, desk.input.date));
  for (const [i, s] of spans.entries()) {
    if (!s) continue;
    if (s.to < RECORD_START) return beforeRecord(desk, labelOf(plan.when[i]));
    if (s.from > desk.today) return forecast(desk, items);
  }
  const when = plan.when[0];
  if (plan.magnitude && plan.when.length === 1 && when.kind !== "day" && !plan.rank) {
    const rows = await pairs(desk, items, when);
    if (!rows.length)
      return say(desk, "answered", "변화율을 계산할 자료가 부족합니다.", "기간의 처음과 마지막을 같은 기준으로 비교할 수 없습니다.", keysFor(items[0]));
    const results = rows.map(({ item, then, now }) => {
      const ch = moved(now.value, then.value);
      const description = !ch ? "변화율을 계산할 수 없습니다" : ch.dir === "flat" ? "거의 그대로입니다" : `${pctOf(ch)} ${did(ch.dir)}습니다`;
      return `${item.name}${topicParticle(item.name)} ${description}.`;
    });
    return say(desk, "answered", results[0], results.slice(1).join(" "), keysFor(items[0]), pairTable(rows, "같은 기간의 변화율", null));
  }
  if (items.length === 1 && plan.when.length === 1) return asked(when, desk.input.date) && when.kind !== "day" ? overRange(desk, items[0], when, plan.rank) : onDay(desk, items[0], when);
  if (plan.when.length === 1) return together(desk, items, when);
  return sideBySide(desk, items, plan.when);
}

const noValues = (desk: Desk, item: Item, label: string): Found =>
  say(desk, "answered", `${label}의 ${item.name} 자료는 없습니다.`, "멀리 떨어진 날의 값으로 대신하지 않습니다. 다른 때나 다른 항목으로 물어봐 주세요.", keysFor(item));

/** The closest value on or before a day, up to ten days back. */
async function valueOn(desk: Desk, item: Item, date: string): Promise<DayPoint | null> {
  const to = date > desk.input.date ? desk.input.date : date;
  return (await item.load(desk.db, addDays(date, -NEAR_DAYS), to)).at(-1) ?? null;
}

/** `noted`: with the day's second figure, only where the table shows it too. */
const factOn = (item: Item, p: DayPoint, lead = "", noted = false): Fact => ({ text: `${item.name}, ${lead}${ymd(p.date)}: ${said(item, p.value)}${noted && p.note ? `, ${p.note}` : ""}`, dates: [p.date], item: item.name });
const nowFact = (item: Item, p: DayPoint, noted = false): Fact => ({ text: `${item.name}, 지금(가장 최근 값, ${ymd(p.date)}): ${said(item, p.value)}${noted && p.note ? `, ${p.note}` : ""}`, dates: [p.date], item: item.name, tag: "now" });

/** "지금 값은 2025년 12월 7일(일)보다 10.0% 높음 (500원 차이)" */
function changeFact(item: Item, subject: string, than: string, now: number, then: number, dates: string[], tag?: Fact["tag"]): Fact[] {
  const ch = moved(now, then);
  if (!ch) return [];
  const gap = fmt(Math.abs(Number(now.toFixed(item.digits)) - Number(then.toFixed(item.digits))), item.digits);
  return [
    {
      text: `${item.name}, ${subject} ${than}${ch.dir === "flat" ? "과 거의 같음" : `보다 ${pctOf(ch)} ${ch.dir === "up" ? "높음" : "낮음"}(${gap}${item.say.after} 차이)`}`,
      dates,
      item: item.name,
      tag,
      dir: ch.dir,
    },
  ];
}

async function onDay(desk: Desk, item: Item, when: When): Promise<Found> {
  const { points, now } = await nowOf(desk, item, 365);
  const columns = [{ label: "때" }, { label: unit(item) }, { label: "지금은 그때보다" }];
  const row = (label: string, p: DayPoint, hit: boolean) => ({
    cells: [c(label, { note: ymdShort(p.date) }), strong(num(item, p.value), p.note ? { note: p.note } : {}), now && p !== now && p.date !== now.date ? c("", { change: moved(now.value, p.value) ?? undefined }) : c("")],
    hit,
  });
  const done = (sub: string, rows: Evidence["rows"], facts: Fact[]): Found => ({
    kind: "facts",
    evidence: { title: item.name, sub, columns, rows, source: item.source, go: item.go },
    facts,
    next: nextOf(desk, ...keysFor(item)),
  });

  if (when.kind === "latest") {
    if (!now) return noValues(desk, item, "최근");
    const past = ([["하루 전", 1], ["일주일 전", 7], ["1년 전", 365]] as const).flatMap(([label, days]) => {
      const p = baseline(points, now.date, days);
      return p ? [{ label, p }] : [];
    });
    return done(
      "가장 최근 값",
      [row("지금", now, true), ...past.map(({ label, p }) => row(label, p, false))],
      [nowFact(item, now, true), ...past.flatMap(({ label, p }) => [factOn(item, p, `${label} `, true), ...changeFact(item, "지금 값은", `${label}(${ymd(p.date)})`, now.value, p.value, [now.date, p.date], "now")])],
    );
  }

  const target = when.kind === "day" ? when.date : now ? addDays(now.date, -(when as { days: number }).days) : null;
  const p = target && (when.kind === "day" ? await valueOn(desk, item, target) : await agoPoint(desk, item, now!, target));
  if (!target || !p) return noValues(desk, item, labelOf(when));
  const other = p.date !== target;
  const facts: Fact[] = [];
  if (other) facts.push({ text: `물어본 때는 ${ymd(target)}인데 그날 값이 없어, 그 앞의 가장 가까운 날인 ${ymd(p.date)} 값을 찾음`, dates: [target, p.date] });
  facts.push(factOn(item, p, when.kind === "ago" ? `${labelOf(when)} ` : "", true));
  const rows = [row(when.kind === "ago" ? labelOf(when) : "물어보신 때", p, true)];
  if (now && now.date !== p.date) {
    rows.push(row("지금", now, false));
    facts.push(nowFact(item, now, true), ...changeFact(item, "지금 값은", ymd(p.date), now.value, p.value, [now.date, p.date], "now"));
  }
  return done(other ? `${ymd(target)}에는 값이 없어 그 앞의 가장 가까운 날을 찾았습니다` : "물어보신 날의 값", rows, facts);
}

/** The point some days before the latest one; asked for again when it is further back than a year. */
async function agoPoint(desk: Desk, item: Item, now: DayPoint, target: string): Promise<DayPoint | null> {
  if (target < RECORD_START) return null;
  return (await item.load(desk.db, addDays(target, -NEAR_DAYS), target)).at(-1) ?? null;
}

const mean = (points: DayPoint[]) => points.reduce((s, p) => s + p.value, 0) / points.length;

async function overRange(desk: Desk, item: Item, when: When, rank: Plan["rank"]): Promise<Found> {
  const { now } = await nowOf(desk, item, 365);
  // Relative periods end at the item's own latest stored value. A source that
  // is two days late must not make the answer look as if it covered today.
  const span = asked(when, now?.date ?? desk.input.date)!;
  const from = span.from < RECORD_START ? RECORD_START : span.from;
  const to = span.to > (now?.date ?? desk.input.date) ? (now?.date ?? desk.input.date) : span.to;
  const points = from <= to ? await item.load(desk.db, from, to) : [];
  const label = labelOf(when);
  if (!points.length) return noValues(desk, item, label);

  const [a, z] = [points[0], points.at(-1)!];
  const average = mean(points);
  const ranked = [...points].sort((x, y) => y.value - x.value);
  const [high, low] = [ranked[0], ranked.at(-1)!];
  const period = a.date === z.date ? ymd(a.date) : `${ymd(a.date)}–${a.date.slice(0, 4) === z.date.slice(0, 4) ? md(z.date) : ymd(z.date)}`;
  const incomplete = span.to > to;
  const facts: Fact[] = [{ text: `물어본 때: ${label}. 값이 있는 날은 ${period} 사이의 ${points.length}일${incomplete ? `, 마지막 자료는 ${ymd(z.date)}까지 들어와 있음` : ""}`, dates: [from, to, a.date, z.date] }];
  const sub = `${label}, ${a.date === z.date ? "" : `${md(a.date)}–${md(z.date)} `}값이 있는 ${points.length}일${incomplete ? `, ${ymd(z.date)}까지` : ""}`;
  const go = { source: item.source, go: item.go };
  const next = nextOf(desk, ...keysFor(item));
  const line = (name: string, value: number, date?: string, hit = false) => ({ cells: [c(name), c(date ? ymdShort(date) : ""), strong(num(item, value))], hit });
  const columns = [{ label: "구분" }, { label: "날짜" }, { label: unit(item) }];
  const nowRow = now && now.date > z.date ? [line("지금", now.value, now.date)] : [];

  if (rank) {
    const top = (rank === "high" ? ranked : ranked.reverse()).slice(0, 3);
    const how = rank === "high" ? sizes(item).wasHigh : sizes(item).wasLow;
    facts.push(...top.map((p, i) => ({ ...factOn(item, p, i ? `${i + 1}번째로 ${how} 날 ` : `가장 ${how} 날 `), tag: i ? undefined : rank })));
    if (now && now.date !== top[0].date) facts.push(nowFact(item, now), ...changeFact(item, "지금 값은", ymd(top[0].date), now.value, top[0].value, [now.date, top[0].date], "now"));
    return {
      kind: "facts",
      evidence: {
        title: item.name,
        sub,
        columns,
        rows: [...top.map((p, i) => line(i ? `${i + 1}번째로 ${how} 날` : `가장 ${how} 날`, p.value, p.date, !i)), ...(now && !top.some((p) => p.date === now.date) ? [line("지금", now.value, now.date)] : [])],
        ...go,
      },
      facts,
      next,
    };
  }

  const extremes = [`가장 ${sizes(item).wasHigh} 날`, `가장 ${sizes(item).wasLow} 날`];
  facts.push({ text: `${item.name}, ${label} 평균: ${said(item, average)}`, dates: [from, to, a.date, z.date], item: item.name, tag: "avg" });
  if (points.length <= MAX_DAILY_ROWS) facts.push(...points.map((p) => factOn(item, p)));
  else facts.push({ ...factOn(item, high, `${extremes[0]} `), tag: "high" }, { ...factOn(item, low, `${extremes[1]} `), tag: "low" }, factOn(item, a, "처음 "), factOn(item, z, "마지막 "));
  if (a.date !== z.date) facts.push(...changeFact(item, `${label}의 마지막 값(${ymd(z.date)})은`, `처음 값(${ymd(a.date)})`, z.value, a.value, [a.date, z.date]));
  if (nowRow.length) facts.push(nowFact(item, now!), ...changeFact(item, "지금 값은", `${label} 평균`, now!.value, average, [now!.date, from, to], "now"));
  const body =
    points.length <= MAX_DAILY_ROWS
      ? points.map((p) => line("하루 값", p.value, p.date))
      : [line(extremes[0], high.value, high.date), line(extremes[1], low.value, low.date), line("처음", a.value, a.date), line("마지막", z.value, z.date)];
  return { kind: "facts", evidence: { title: item.name, sub, columns, rows: [line("평균", average, undefined, true), ...body, ...nowRow], ...go }, facts, next };
}

type Pair = { item: Item; then: DayPoint; now: DayPoint; latest: boolean };

/**
 * Several items over the same days: where each started and ended. Sources lag
 * by different days, so a period up to now ends on the last day all of them have.
 */
async function pairs(desk: Desk, items: Item[], when: When): Promise<Pair[]> {
  const days = when.kind === "past" || when.kind === "ago" ? when.days : 7;
  const series = await Promise.all(items.map(async (item) => {
    if (when.kind === "range") {
      const from = when.from < RECORD_START ? RECORD_START : when.from;
      const to = when.to > desk.input.date ? desk.input.date : when.to;
      const points = from <= to ? await item.load(desk.db, from, to) : [];
      return { item, points, now: points.at(-1) };
    }
    return { item, ...(await nowOf(desk, item, days + item.fresh)) };
  }));
  if (!series.length || series.some((s) => !s.now)) return [];
  const maps = series.map((s) => new Map(s.points.map((p) => [p.date, p])));
  const common = series[0].points.filter((p) => maps.every((m) => m.has(p.date)));
  const end = common.at(-1);
  if (!end || (when.kind !== "range" && end.date < addDays(desk.input.date, -Math.max(...items.map((i) => i.fresh))))) return [];
  const start = when.kind === "range" ? common[0] : baseline(common, end.date, days);
  if (!start || start.date >= end.date) return [];
  return series.map(({ item, now }, i) => ({
    item, then: maps[i].get(start.date)!, now: maps[i].get(end.date)!,
    latest: when.kind !== "range" && end.date === now?.date,
  }));
}

function pairTable(rows: Pair[], title: string, days: number | null): Evidence {
  const columns = days && rows.every((r) => r.latest) ? [agoLabel(days), "지금"] : ["처음", "마지막"];
  const dates = new Set(rows.map((p) => `${p.then.date}|${p.now.date}`));
  const shared = dates.size === 1;
  return {
    title,
    sub: shared ? `${ymd(rows[0].then.date)}과 ${md(rows[0].now.date)}` : "날짜는 항목마다 적었습니다",
    columns: [{ label: "항목" }, { label: columns[0] }, { label: columns[1] }],
    rows: rows.map(({ item, then, now }, i) => ({
      cells: [c(item.name, { note: shared ? unit(item) : `${unit(item)}, ${md(then.date)}과 ${md(now.date)}` }), c(num(item, then.value)), strong(num(item, now.value), { change: moved(now.value, then.value) ?? undefined })],
      hit: i === 0,
    })),
    source: [...new Set(rows.map((p) => p.item.source))].join(", "),
    go: rows[0].item.go,
  };
}

async function together(desk: Desk, items: Item[], when: When): Promise<Found> {
  if (when.kind === "day") return sideBySide(desk, items, [when]);
  const rows = await pairs(desk, items, when);
  if (!rows.length) return say(desk, "answered", "같은 기간에 비교할 수 있는 자료가 부족합니다.", "각 항목에 값이 있는 공통 날짜를 두 개 이상 확인할 수 없습니다.", keysFor(items[0]));
  const days = when.kind === "past" || when.kind === "ago" ? when.days : 7;
  const ranged = when.kind === "range";
  const facts = rows.flatMap(({ item, then, now, latest }): Fact[] => [
    factOn(item, then, ranged ? "처음 " : `${agoLabel(days)} `),
    latest ? nowFact(item, now) : factOn(item, now, "마지막 "),
    ...changeFact(item, latest ? "지금 값은" : `마지막 값(${ymd(now.date)})은`, ranged ? `처음 값(${ymd(then.date)})` : `${agoLabel(days)}(${ymd(then.date)})`, now.value, then.value, [then.date, now.date], latest ? "now" : undefined),
  ]);
  for (const item of items) if (!rows.some((r) => r.item === item)) facts.push({ text: `${item.name}: 그 기간의 자료 없음`, dates: [], item: item.name });
  return { kind: "facts", evidence: pairTable(rows, ranged ? `${labelOf(when)} 사이의 변화` : `같은 ${spanLabel(days)} 동안의 변화`, ranged ? null : days), facts, next: nextOf(desk, ...keysFor(items[0])) };
}

/** Several times (and items) one under another: a day's value or a period's average. */
async function sideBySide(desk: Desk, items: Item[], whens: When[]): Promise<Found> {
  const facts: Fact[] = [];
  const rows: Evidence["rows"] = [];
  let any = false;
  for (const item of items) {
    const { now } = await nowOf(desk, item, 0);
    let base: { label: string; value: number; dates: string[] } | null = null;
    for (const when of whens) {
      const label = labelOf(when);
      const span = asked(when, now?.date ?? desk.input.date);
      let cell: { value: number; note: string; dates: string[]; avg: boolean } | null = null;
      if (span && when.kind !== "day") {
        const to = span.to > (now?.date ?? desk.input.date) ? (now?.date ?? desk.input.date) : span.to;
        const points = span.from <= to ? await item.load(desk.db, span.from < RECORD_START ? RECORD_START : span.from, to) : [];
        if (points.length) cell = { value: mean(points), note: `${points.length}일 평균`, dates: [span.from, to, points[0].date, points.at(-1)!.date], avg: true };
      } else {
        const p = when.kind === "latest" ? now : when.kind === "day" ? await valueOn(desk, item, when.date) : now ? await agoPoint(desk, item, now, addDays(now.date, -(when as { days: number }).days)) : null;
        if (p) cell = { value: p.value, note: ymdShort(p.date), dates: [p.date], avg: false };
      }
      const name = items.length > 1 ? item.name : label;
      if (!cell) {
        rows.push({ cells: [c(name, { note: items.length > 1 ? label : undefined }), NONE, c("")] });
        facts.push({ text: `${item.name}, ${label}: 자료 없음`, dates: span ? [span.from, span.to] : [], item: item.name });
        continue;
      }
      any = true;
      rows.push({
        cells: [c(name, { note: items.length > 1 ? `${label}, ${cell.note}` : cell.note }), strong(num(item, cell.value)), base ? c("", { change: moved(cell.value, base.value) ?? undefined }) : c("")],
        hit: !base,
      });
      facts.push({ text: `${item.name}, ${label}${cell.avg ? " 평균" : when.kind === "day" && cell.dates[0] === when.date ? "" : ` (${ymd(cell.dates[0])})`}: ${said(item, cell.value)}`, dates: cell.dates, item: item.name, tag: cell.avg ? "avg" : when.kind === "latest" ? "now" : undefined });
      if (base) facts.push(...changeFact(item, `${label}${cell.avg ? " 평균은" : "의 값은"}`, base.label, cell.value, base.value, [...cell.dates, ...base.dates], cell.avg ? "avg" : when.kind === "latest" ? "now" : undefined));
      base ??= { label, value: cell.value, dates: cell.dates };
    }
  }
  if (!any) return noValues(desk, items[0], labelOf(whens[0]));
  const units = [...new Set(items.map(unit))];
  return {
    kind: "facts",
    evidence: {
      title: items.length > 1 ? items.map((i) => i.name).join(", ") : items[0].name,
      sub: units.length === 1 ? null : "단위는 항목마다 다릅니다",
      columns: [{ label: items.length > 1 ? "항목" : "때" }, { label: units.length === 1 ? units[0] : units.join(", ") }, { label: whens.length > 1 ? "첫 줄보다" : "" }],
      rows,
      source: [...new Set(items.map((i) => i.source))].join(", "),
      go: items[0].go,
    },
    facts,
    next: nextOf(desk, ...keysFor(items[0])),
  };
}

// ───────────── said by rule ─────────────

async function why(desk: Desk, plan: Plan, items: Item[]): Promise<Found> {
  if (!items.length && plan.items.includes("imports")) {
    const found = await imports(desk, { ...plan, kind: "imports" });
    return found.kind === "said" ? found : say(desk, "answered", "수입량이 달라진 까닭을 적어 둔 자료는 없습니다.", "대신 물어보신 때의 수입 통계를 찾았습니다.", ["imp", "when"], found.evidence);
  }
  const first = plan.when[0];
  const when: When =
    first.kind === "latest"
      ? { kind: "past", days: 7 }
      : first.kind === "day" // a day moves against the days before it
        ? { kind: "range", from: addDays(first.date, -7), to: first.date, label: `${ymd(first.date)}까지 일주일` }
        : first;
  const days = when.kind === "past" || when.kind === "ago" ? when.days : null;
  const main = items[0] ?? itemOf("at.peeled")!;

  // a price in China is the one thing whose parts are on record
  const origin = main.code.match(/^cny?\.(\w+)\.(\w+)$/);
  if (origin && items.every((i) => i.go?.section === "china" || i.code === "fx.cny") && days) {
    const [quote, fx] = [itemOf(`cny.${origin[1]}.${origin[2]}`)!, itemOf("fx.cny")!];
    const { points, now } = await nowOf(desk, quote, days);
    const then = now && baseline(points, now.date, days);
    if (now && then) {
      const rates = await fx.load(desk.db, addDays(then.date, -14), now.date);
      const point = (p: DayPoint) => {
        const rate = rates.filter((r) => r.date <= p.date).at(-1)?.value ?? null;
        return { date: p.date, low: p.value, high: p.value, mid: p.value, rate, krw: rate == null ? null : p.value * 2 * rate };
      };
      const draft = whyDraft(itemOf(`cn.${origin[1]}.${origin[2]}`)!.name, point(now), point(then), spanLabel(days));
      if (draft) return say(desk, "answered", draft.first, draft.rest, ["lyjx", "krw", "grade"], draft.evidence);
    }
  }

  // anything else: what else moved over the same days
  const beside = [main, ...items.slice(1)];
  const add = (code: string) => beside.length < 3 && !beside.some((i) => i.code === code) && beside.push(itemOf(code)!);
  if (main.code.startsWith("at.")) add(main.code.replace("at.", "atkg."));
  else add("at.peeled");
  add(main.go?.section === "china" ? "fx.cny" : "cn.jinxiang.ybhj");
  let rows = await pairs(desk, beside, when);
  while (!rows.length && beside.length > Math.max(items.length, 1)) {
    beside.pop();
    rows = await pairs(desk, beside, when);
  }
  if (!rows.length && items.length > 1) return say(desk, "answered", "두 값의 변화 원인을 확인할 수 없습니다.", "같은 기간에 비교할 수 있는 자료가 부족합니다.", keysFor(main));
  const own = rows.find((r) => r.item === main);
  if (!own) return noValues(desk, main, labelOf(when));
  const words = rows
    .filter((r) => !r.item.code.startsWith("atkg"))
    .slice(0, 2)
    .map(({ item, then, now }) => {
      const ch = moved(now.value, then.value)!;
      return { name: `${item.name}${topicParticle(item.name)}`, did: ch.dir === "flat" ? "거의 그대로" : `${pctOf(ch)} ${did(ch.dir)}`, flat: ch.dir === "flat" };
    });
  const moves = words.map((w, i) => `${w.name} ${w.did}${i < words.length - 1 ? (w.flat ? "이고" : "고") : w.flat ? "입니다" : "습니다"}`).join(", ");
  const span = days ? spanLabel(days) : labelOf(when);
  return say(
    desk,
    "answered",
    items.length > 1 ? "두 값이 그렇게 움직인 까닭을 적어 둔 자료는 없습니다." : `${main.name}${subjectParticle(main.name)} 움직인 까닭을 적어 둔 자료는 없습니다.`,
    `대신 같은 ${span} 동안 움직인 값을 찾았습니다. ${moves}.`,
    keysFor(main),
    pairTable(rows, `같은 ${span} 동안의 변화`, days),
  );
}

async function stand(desk: Desk, item: Item): Promise<Found> {
  const ready = item.code === "at.peeled" && desk.fixed.find((q) => q.key === "dear");
  if (ready) return { kind: "said", status: "answered", answer: ready.answer };
  const { points, now } = await nowOf(desk, item, 365);
  const s = now && standing(points);
  if (!s) return noValues(desk, item, "최근");
  const { high, low, wasHigh, wasLow } = sizes(item);
  const word = s.word === "비싼 편" ? `${high} 편` : s.word === "싼 편" ? `${low} 편` : s.word;
  return say(
    desk,
    "answered",
    word ? `지난 1년 가운데 ${word}입니다.` : "지난 1년의 자료가 적어 어느 편인지 말씀드릴 수 없습니다.",
    `값이 있는 ${s.days}일 가운데 지금보다 ${wasLow} 날이 ${s.cheaper}일, ${wasHigh} 날이 ${s.dearer}일입니다.`,
    keysFor(item),
    {
      title: `${item.name}, 지난 1년`,
      sub: `${ymdShort(s.start)}~${ymdShort(s.now.date)} 중 값이 있는 ${s.days}일`,
      columns: [{ label: "구분" }, { label: "날짜" }, { label: unit(item) }],
      rows: [
        { cells: [c(`가장 ${wasHigh} 날`), c(ymdShort(s.high.date)), strong(num(item, s.high.value))] },
        { cells: [c("지금"), c(ymdShort(s.now.date)), strong(num(item, s.now.value))], hit: true },
        { cells: [c("한가운데 값"), c(""), strong(num(item, s.middle))] },
        { cells: [c(`가장 ${wasLow} 날`), c(ymdShort(s.low.date)), strong(num(item, s.low.value))] },
      ],
      source: item.source,
      go: item.go,
    },
  );
}

/** Always the same figures, whichever way they point. */
async function buy(desk: Desk, item: Item): Promise<Found> {
  const { points, now } = await nowOf(desk, item, 365);
  const s = now && standing(points);
  const first = "사고파는 판단은 답해 드리지 않습니다.";
  if (!now || !s) return say(desk, "refused", first, `${item.name} 값도 최근 자료가 없어 보여 드리지 못합니다.`, keysFor(item));
  const row = (label: string, days: number) => {
    const p = baseline(points, now.date, days);
    return { cells: [c(label, p ? { note: ymdShort(p.date) } : {}), p ? strong(num(item, p.value), { note: unit(item) }) : NONE, p ? c("", { change: moved(now.value, p.value) ?? undefined }) : c("")] };
  };
  return say(
    desk,
    "refused",
    first,
    `판단하실 때 보실 값을 모았습니다. ${item.name}${topicParticle(item.name)} 지난 1년 가운데 값이 있는 ${s.days}일 중 지금보다 쌌던 날이 ${s.cheaper}일, 비쌌던 날이 ${s.dearer}일입니다.`,
    keysFor(item),
    {
      title: item.name,
      sub: `날 수는 지난 1년 가운데 값이 있는 ${s.days}일에서 셌습니다`,
      columns: [{ label: "구분" }, { label: "값" }, { label: "지금은 그때보다" }],
      rows: [
        { cells: [c("지금", { note: ymdShort(now.date) }), strong(num(item, now.value), { note: unit(item) }), c("")], hit: true },
        row("일주일 전", 7),
        row("1년 전", 365),
        { cells: [c("지금보다 쌌던 날"), strong(`${s.cheaper}일`), c("")] },
        { cells: [c("지금보다 비쌌던 날"), strong(`${s.dearer}일`), c("")] },
      ],
      source: item.source,
      go: item.go,
    },
  );
}

const MONTH = 30;

/** What each item did over the last month, and over the month that followed this day a year ago. */
async function forecast(desk: Desk, items: Item[]): Promise<Found> {
  const rows: Evidence["rows"] = [];
  const words: string[] = [];
  const shown: Item[] = [];
  const selected = items.slice(0, 2);
  const shared = selected.length > 1 ? await pairs(desk, selected, { kind: "past", days: MONTH }) : [];
  if (selected.length > 1 && !shared.length)
    return say(desk, "refused", "앞으로의 값은 답해 드리지 않습니다.", "같은 기간에 두 값을 비교할 자료가 부족합니다.", keysFor(selected[0]));
  for (const item of selected) {
    const { points, now } = await nowOf(desk, item, 365);
    if (!now) continue;
    shown.push(item);
    const name = (note: string) => c(items.length > 1 ? item.name : note, items.length > 1 ? { note } : {});
    const add = (label: string, then: DayPoint | null, end: DayPoint | null, hit: boolean) =>
      rows.push({ cells: [name(label), then ? c(num(item, then.value), { note: ymdShort(then.date) }) : NONE, then && end ? strong(num(item, end.value), { note: ymdShort(end.date), change: moved(end.value, then.value) ?? undefined }) : NONE], hit });
    const common = shared.find((r) => r.item === item);
    const last = common?.now ?? now;
    const recent = common?.then ?? baseline(points, last.date, MONTH);
    add("최근 한 달", recent, last, false);
    const start = baseline(points, last.date, 365);
    const end = start && baseline(points, addDays(last.date, MONTH - 365), 0);
    const lastYear = start && end && end.date > start.date ? { start, end } : null;
    add("작년 같은 때부터 한 달", lastYear?.start ?? null, lastYear?.end ?? null, true);
    if (recent) {
      const change = moved(last.value, recent.value);
      if (change) words.push(`${item.name}${topicParticle(item.name)} ${ymdShort(recent.date)}부터 ${ymdShort(last.date)}까지 ${change.dir === "flat" ? "거의 그대로였습니다" : `${pctOf(change)} ${did(change.dir)}습니다`}.`);
    }
  }
  const first = "앞으로의 값은 답해 드리지 않습니다.";
  if (!shown.length) return say(desk, "refused", first, "지금까지의 값은 찾아 드릴 수 있습니다.", ["dear", "lyat"]);
  return say(desk, "refused", first, `${words.join(" ")} 올해도 같다는 뜻은 아닙니다.`.trim(), keysFor(shown[0]), {
    title: shown.map((i) => i.name).join(", "),
    sub: [...new Set(shown.map(unit))].join(", "),
    columns: [{ label: "때" }, { label: "처음" }, { label: "마지막" }],
    rows,
    source: [...new Set(shown.map((i) => i.source))].join(", "),
    go: shown[0].go,
  });
}

// ───────────── customs statistics ─────────────

const HS = new Map(HS_CODES.map((h) => [h.code, h.name]));

async function imports(desk: Desk, plan: Plan): Promise<Found> {
  const { db, input } = desk;
  const { shown, options } = importMonths(input.date, input.customsMonths, null);
  if (!shown) return say(desk, "answered", "확정된 수입 통계가 아직 없습니다.", "관세청이 매달 15일쯤 지난달 자료를 확정합니다.", ["when", "src"]);
  const confirmed = new Set(options);
  const spans = plan.when.map((w) => ({ label: w.kind === "past" ? null : w.kind === "latest" || w.kind === "ago" ? null : labelOf(w), ...monthsOf(w, shown) }));
  const first = monthOf(RECORD_START);
  if (spans.every((s) => s.to < first)) return beforeRecord(desk, spans[0].label ?? ymLabel(spans[0].from));
  if (spans.every((s) => s.from > monthOf(desk.today))) return say(desk, "refused", "앞으로의 수입량은 답해 드리지 않습니다.", `지금은 ${ymLabel(shown)} 자료까지 나와 있습니다.`, ["imp", "when"]);
  const groups = spans.map((s) => ({ ...s, months: monthRange(s.from < first ? first : s.from, s.to > shown ? shown : s.to).filter((m) => confirmed.has(m)) }));
  const missing = [...new Set(spans.flatMap((s) => monthRange(s.from < first ? first : s.from, s.to).filter((m) => !confirmed.has(m))))].sort();
  const wanted = [...new Set(groups.flatMap((g) => g.months))].sort();
  if (!wanted.length) return say(desk, "answered", `${spans[0].label ?? ymLabel(spans[0].from)}의 수입 통계는 아직 확정되지 않았습니다.`, `관세청이 매달 15일쯤 지난달 자료를 확정합니다. 지금은 ${ymLabel(shown)} 자료까지 나와 있습니다.`, ["when", "imp"]);

  const months = [...new Set([...wanted, ...wanted.map((m) => addMonths(m, -12))])];
  const [rows, rates] = await Promise.all([
    all<CustomsRow>(() => {
      let q = db.from("customs_imports").select("ym,hs_code,country_code,country_name,weight_kg,value_usd").in("ym", months);
      if (plan.country) q = q.eq("country_code", plan.country);
      if (plan.product) q = q.eq("hs_code", plan.product);
      return q.order("ym").order("country_code").order("hs_code");
    }),
    all<{ ym: string; krw: number }>(() => db.from("fx_monthly").select("ym,krw").eq("currency", "USD").in("ym", months).order("ym")),
  ]);
  const rate = new Map(rates.map((r) => [r.ym, Number(r.krw)]));
  /** Weight, and the price in 원/kg when every month has its exchange rate. */
  const total = (ms: string[], pick: (r: CustomsRow) => boolean = () => true) => {
    const own = rows.filter((r) => ms.includes(r.ym) && pick(r));
    const kg = own.reduce((s, r) => s + Number(r.weight_kg), 0);
    const krw = kg > 0 && own.every((r) => rate.has(r.ym)) ? own.reduce((s, r) => s + Number(r.value_usd) * rate.get(r.ym)!, 0) / kg : null;
    return { kg, krw };
  };
  const yearBefore = (ms: string[], pick?: (r: CustomsRow) => boolean) => (ms.every((m) => confirmed.has(addMonths(m, -12))) ? total(ms.map((m) => addMonths(m, -12)), pick).kg : null);

  const country = plan.country ? (rows.find((r) => r.country_code === plan.country)?.country_name ?? COUNTRY_KO.get(plan.country) ?? null) : null;
  if (plan.country && !country) return say(desk, "answered", "그 나라에서 들어온 마늘은 통계에 없습니다.", `물어보신 때는 ${ymLabel(wanted[0])}부터 ${ymLabel(wanted.at(-1)!)}까지로 보았습니다.`, ["imp", "when"]);
  const product = plan.product ? HS.get(plan.product)! : null;
  const name = `${country ? `${country}산 ` : ""}${product ?? "마늘"} 수입량`;

  const facts: Fact[] = [];
  const table: Evidence["rows"] = [];
  const add = (label: string, ms: string[], opts: { pick?: (r: CustomsRow) => boolean; hit?: boolean; sum?: boolean; item?: string; note?: string } = {}) => {
    const t = total(ms, opts.pick);
    const before = yearBefore(ms, opts.pick);
    const ch = before ? moved(t.kg, before) : null;
    table.push({
      cells: [c(label, { note: t.krw == null ? opts.note : `1kg에 ${won(t.krw)}` }), strong(importWeight(t.kg)), ch ? c("", { change: ch }) : c(before === 0 && t.kg ? "작년에는 없음" : before == null ? "자료 없음" : "")],
      hit: opts.hit,
    });
    facts.push({
      text: `${opts.item ?? name}, ${label}: ${importWeight(t.kg)}${t.krw == null ? "" : `, 수입 가격 1kg에 ${won(t.krw)}`}${!ch ? "" : ch.dir === "flat" ? ", 1년 전 같은 때와 거의 같음" : `, 1년 전 같은 때보다 ${pctOf(ch)} ${ch.dir === "up" ? "많음" : "적음"}`}`,
      dates: [...ms, ...ms.map((m) => addMonths(m, -12))],
      item: opts.item ?? name,
      tag: opts.sum ? "sum" : undefined,
      dir: ch?.dir,
    });
  };

  const period = (ms: string[]) => (ms.length === 1 ? ymLabel(ms[0]) : `${ymLabel(ms[0])}–${ymLabel(ms.at(-1)!)}`);
  const by = plan.by === "country" && plan.country ? "month" : plan.by === "product" && plan.product ? "month" : plan.by;
  let head = "달";
  if (groups.length > 1) {
    head = "때";
    for (const [i, g] of groups.entries()) if (g.months.length) add(g.label ?? period(g.months), g.months, { hit: !i });
    const [a, b] = groups;
    if (a.months.length && b.months.length) {
      const ch = moved(total(b.months).kg, total(a.months).kg);
      if (ch) facts.push({ text: `${name}, ${b.label ?? period(b.months)}은 ${a.label ?? period(a.months)}${ch.dir === "flat" ? "과 거의 같음" : `보다 ${pctOf(ch)} ${ch.dir === "up" ? "많음" : "적음"}`}`, dates: [...a.months, ...b.months], item: name, dir: ch.dir });
    }
  } else if (by !== "month") {
    head = by === "country" ? "나라" : "품목";
    const keyOf = (r: CustomsRow) => (by === "country" ? r.country_code : r.hs_code);
    const keys = [...new Set(rows.filter((r) => wanted.includes(r.ym) && Number(r.weight_kg) > 0).map(keyOf))]
      .map((key) => ({ key, kg: total(wanted, (r) => keyOf(r) === key).kg }))
      .sort((x, y) => y.kg - x.kg);
    for (const [i, { key }] of keys.slice(0, 8).entries()) {
      const label = by === "country" ? rows.find((r) => r.country_code === key)!.country_name : (HS.get(key) ?? key);
      add(label, wanted, { pick: (r) => keyOf(r) === key, hit: !i, item: `${by === "country" ? `${label}산` : label} ${by === "country" ? (product ?? "마늘") : ""} 수입량`.replace(/\s+/g, " ") });
    }
    if (keys.length > 1) add("모두 합쳐", wanted, { sum: true });
    facts.unshift({ text: `물어본 때: ${period(wanted)}`, dates: wanted });
  } else {
    if (wanted.length > 1) add("모두 합쳐", wanted, { hit: true, sum: true });
    // a long period reads by the year
    if (wanted.length > MAX_MONTH_ROWS) for (const y of [...new Set(wanted.map((m) => m.slice(0, 4)))].reverse()) add(`${y}년`, wanted.filter((m) => m.startsWith(y)), {});
    else for (const m of [...wanted].reverse()) add(ymLabel(m), [m], { hit: wanted.length === 1 });
  }
  const missingLabel = missing.length ? missing.map(ymLabel).join(", ") : null;
  const missingText = missing.length === 1 ? `${ymLabel(missing[0])}부터는 아직 확정되지 않아 넣지 않음` : missingLabel ? `${missingLabel}은 아직 확정되지 않아 넣지 않음` : "";
  facts.push({ text: `확정된 자료는 ${ymLabel(shown)}까지 나와 있음${missingText ? `. ${missingText}` : ""}`, dates: [shown, ...missing] });
  return {
    kind: "facts",
    evidence: {
      title: name,
      sub: `${groups.length > 1 ? "" : `${period(wanted)}, `}확정된 ${ymLabel(shown)} 자료까지${missingLabel ? `, ${missingLabel}은 아직 확정되지 않음` : ""}`,
      columns: [{ label: head }, { label: "수입량" }, { label: "1년 전보다" }],
      rows: table,
      source: SOURCE.customs,
      go: { section: "imports", label: "한국 마늘 수입에서 보기" },
    },
    facts,
    next: nextOf(desk, "when", "imp", "two"),
  };
}

const COUNTRY_KO = new Map(Object.entries({ CN: "중국", VN: "베트남", US: "미국", ES: "스페인", EG: "이집트", IN: "인도", TH: "태국", JP: "일본", TW: "대만", AR: "아르헨티나", MM: "미얀마", ID: "인도네시아", MY: "말레이시아", FR: "프랑스", IT: "이탈리아" }));

// ───────────── the Chinese supply table ─────────────

const FIELDS = [
  ["planted_area", "재배면적", "만 무"],
  ["production", "생산량", "만 톤"],
  ["exports", "수출량", "만 톤"],
  ["opening_stock", "연초 재고", "만 톤"],
  ["closing_stock", "연말 재고", "만 톤"],
] as const;

function supply(desk: Desk, whens: When[]): Found {
  const reports = [...desk.input.supply].filter((r) => r.published_on <= desk.today).sort((a, b) => (a.meeting < b.meeting ? 1 : -1));
  const when = whens[0];
  // reports are months apart, so the last days mean the latest one; "작년보다" is in the table as it is: the latest report beside the year before's
  const span = when.kind === "day" || when.kind === "range" ? asked(when, desk.today) : null;
  const own = span ? reports.filter((r) => r.meeting >= monthOf(span.from) && r.meeting <= monthOf(span.to)) : reports;
  if (!own.length) return say(desk, "answered", span ? "그때 발표된 중국 수급표는 없습니다." : "받은 중국 수급표가 없습니다.", "중국 정부는 몇 달에 한 번 수급표를 발표합니다.", ["src", "imp"]);
  const now = own[0];
  const before = reports.find((r) => r.meeting < now.meeting && (r.forecast_year !== now.forecast_year || span)) ?? reports.find((r) => r.meeting < now.meeting) ?? null;
  const shown = before ? [before, now] : [now];
  const title = (r: typeof now) => `${ymLabel(r.meeting)} 발표`;
  const facts: Fact[] = [];
  const rows = FIELDS.flatMap(([key, label, u]) => {
    const [v, p] = [now[key], before?.[key] ?? null].map((x) => (x == null ? null : Number(x)));
    if (v == null && p == null) return [];
    const ch = moved(v, p) ?? undefined;
    for (const r of shown) if (r[key] != null) facts.push({ text: `중국 ${label}, ${title(r)}(${r.forecast_year ?? r.meeting.slice(0, 4)}년 전망): ${fmt(Number(r[key]))}${u}`, dates: [r.meeting, `${r.forecast_year ?? r.meeting.slice(0, 4)}-00`], item: `중국 ${label}`, tag: r === now && !span ? "now" : undefined });
    if (ch && before) facts.push({ text: `중국 ${label}, ${title(now)}는 ${title(before)}${ch.dir === "flat" ? "와 같음" : `보다 ${pctOf(ch)} ${ch.dir === "up" ? "많음" : "적음"}`}`, dates: [now.meeting, before.meeting], item: `중국 ${label}`, dir: ch.dir });
    return [{ cells: [c(label, { note: u }), ...(before ? [p == null ? NONE : c(fmt(p))] : []), v == null ? NONE : strong(fmt(v), { change: ch })] }];
  });
  return {
    kind: "facts",
    evidence: {
      title: "중국 마늘 수급표",
      sub: shown.map((r) => `${title(r)}는 ${r.forecast_year ?? r.meeting.slice(0, 4)}년 전망`).join(", "),
      columns: [{ label: "항목" }, ...shown.map((r) => ({ label: `${r.meeting.slice(2, 4)}년 ${monthOnly(r.meeting)} 발표` }))],
      rows,
      source: "중국 농업농촌부 발표",
      go: { section: "supply", label: "중국 마늘 수급에서 보기" },
    },
    facts,
    next: nextOf(desk, "imp", "why", "src"),
  };
}
