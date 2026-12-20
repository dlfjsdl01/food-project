// The fixed questions (정해진 질문): answered from stored rows alone, with no AI.
// A question the day's rows cannot answer is not on the list.

import { fmt, md, ymLabel, ymd, ymdShort } from "@/lib/dashboard/format";
import {
  type ChinaPoint,
  type DailySource,
  type DashboardInput,
  type DashboardView,
  type LateSource,
  type Point,
  QUOTE_DAYS,
  WINDOW_DAYS,
  atSeries,
  baseline,
  chinaPoint,
  importMonths,
  kamisSeries,
  moved,
} from "@/lib/dashboard/model";
import { GRADES } from "@/supabase/functions/_shared/catalog.ts";
import { addDays, addMonths, monthOf, monthRange } from "@/supabase/functions/_shared/kst.ts";

import type { AskExtra } from "./load";
import type { Answer, Evidence, EvidenceCell } from "./types";
import { against, monthOnly, pctOf, sentences, won } from "./words";

export { sentences };

export const GROUPS = ["지금 값", "지난 값", "뜻과 계산"] as const;
export type FixedQuestion = { key: string; group: (typeof GROUPS)[number]; q: string; answer: Answer };

type Draft = Omit<FixedQuestion, "answer"> & { first: string; rest: string; evidence: Evidence | null; next: string[] };

export const SOURCE = {
  china: "중국 마늘 시세 사이트(大蒜网), 원/위안 환율(한국은행)",
  at: "전국 도매시장 거래가 (aT)",
  customs: "수입 통계 (관세청)",
};
const GO = {
  china: { section: "china", label: "중국 산지 시세에서 보기" },
  domestic: { section: "domestic", label: "국내 시세에서 보기" },
  imports: { section: "imports", label: "한국 마늘 수입에서 보기" },
} as const;

const c = (text: string, more: Omit<EvidenceCell, "text"> = {}): EvidenceCell => ({ text, ...more });
const figure = (text: string, more: Omit<EvidenceCell, "text"> = {}): EvidenceCell => ({ text, strong: true, ...more });
const changeCell = (now: number, then: number): EvidenceCell => {
  const change = moved(now, then);
  return change ? c("", { change }) : c("");
};

/** At least this many days of prices in a year before "비싼 편" means anything. */
export const STANDING_DAYS = 150;

/** Where the latest price stands among the last year's trading days, split in three equal parts by price. */
export function standing(points: Point[]) {
  const now = points.at(-1);
  if (!now) return null;
  const year = points.filter((p) => p.date > addDays(now.date, -365));
  const n = year.length;
  const sorted = [...year].sort((a, b) => a.value - b.value);
  const cheaper = year.filter((p) => p.value < now.value).length;
  const dearer = year.filter((p) => p.value > now.value).length;
  const middle = n % 2 ? sorted[(n - 1) / 2].value : (sorted[n / 2 - 1].value + sorted[n / 2].value) / 2;
  const third = Math.floor((cheaper * 3) / n);
  return { now, start: year[0].date, days: n, cheaper, dearer, middle, low: sorted[0], high: sorted[n - 1], word: n < STANDING_DAYS ? null : (["싼 편", "중간쯤", "비싼 편"] as const)[third] };
}

type Moves = Pick<Draft, "first" | "rest" | "evidence"> & { dir: "up" | "down" | "flat" };

/** What the price in China and the exchange rate each did to a quote in 원. */
export function whyDraft(name: string, now: ChinaPoint, then: ChinaPoint, span: string): Moves | null {
  const [price, rate, krw] = [moved(now.mid, then.mid), moved(now.rate, then.rate), moved(now.krw, then.krw)];
  if (!price || !rate || !krw) return null;
  const did = (x: { dir: string }) => (x.dir === "up" ? "올랐" : "내렸");
  const flat = { p: price.dir === "flat", r: rate.dir === "flat", k: krw.dir === "flat" };
  let rest: string;
  if (flat.p && flat.r) rest = "중국 값과 환율이 모두 거의 그대로입니다.";
  else if (flat.r) rest = `환율은 그대로이고 중국 값이 ${pctOf(price)} ${did(price)}습니다.`;
  else if (flat.p) rest = `중국 값은 그대로인데 환율이 ${pctOf(rate)} ${did(rate)}습니다.`;
  else if (price.dir === rate.dir) rest = `중국 값이 ${pctOf(price)}, 환율이 ${pctOf(rate)} 함께 ${did(price)}습니다.`;
  else rest = `중국 값은 ${pctOf(price)} ${did(price)}지만 환율이 ${pctOf(rate)} ${rate.dir === "up" ? "올라" : "내려"} 원화로는 ${flat.k ? "거의 그대로입니다" : krw.dir === price.dir ? `덜 ${did(krw)}습니다` : `${did(krw)}습니다`}.`;
  return {
    dir: krw.dir,
    first: flat.k ? `${span} 사이 원화로 거의 그대로입니다.` : `${span} 사이 원화로 ${pctOf(krw)} ${did(krw)}습니다.`,
    rest,
    evidence: {
      title: `${name}, ${span} 사이 변화`,
      sub: `${md(then.date)}과 ${md(now.date)}`,
      columns: [{ label: "항목" }, { label: `${span} 전` }, { label: "지금" }],
      rows: [
        { cells: [c("중국 값", { note: "위안/근" }), c(fmt(then.mid, 2)), figure(fmt(now.mid, 2), { change: price })] },
        { cells: [c("환율", { note: "1위안에" }), c(`${fmt(then.rate!, 2)}원`), figure(`${fmt(now.rate!, 2)}원`, { change: rate })] },
        { cells: [c("원화 값", { note: "원/kg" }), c(fmt(then.krw!)), figure(fmt(now.krw!), { change: krw })], hit: true },
      ],
      source: SOURCE.china,
      go: GO.china,
    },
  };
}

/** A past day's value beside today's, for one item. */
function pastDraft(name: string, points: Point[], source: string, go: Evidence["go"]): Pick<Draft, "first" | "rest" | "evidence"> | null {
  const now = points.at(-1);
  const then = now && baseline(points, now.date, 365);
  if (!then) return null;
  return {
    first: `작년 ${md(then.date)}에는 1kg에 ${won(then.value)}이었습니다.`,
    rest: `지금은 ${won(now.value)}으로, ${against(now.value, then.value)}.`,
    evidence: {
      title: name,
      sub: "1kg 값",
      columns: [{ label: "날짜" }, { label: "원/kg" }, { label: "그때와 견주면" }],
      rows: [
        { cells: [c(ymd(then.date)), figure(fmt(then.value)), c("")] },
        { cells: [c(ymd(now.date)), figure(fmt(now.value)), changeCell(now.value, then.value)], hit: true },
      ],
      source,
      go,
    },
  };
}

const LATE: Record<DailySource, { q: string; name: string }> = {
  china: { q: "중국 산지 시세는 왜 아직 없나요?", name: "중국 산지 시세" },
  at: { q: "국내 도매시장 값은 왜 아직 없나요?", name: "국내 도매시장 자료" },
  kamis: { q: "도·소매 조사 가격은 왜 아직 없나요?", name: "도·소매 조사 가격" },
  fx: { q: "환율은 왜 아직 없나요?", name: "환율 자료" },
};
/** More missing days than this are put together in one row. */
const LISTED_DAYS = 4;

function lateDraft({ source, last, missing }: LateSource): Draft {
  const { q, name } = LATE[source];
  const row = (day: string, state: string) => ({ cells: [c(day), c(state)] });
  const owed =
    missing.length > LISTED_DAYS
      ? [row(`${md(missing[0])}–${md(missing.at(-1)!)}`, `평일 ${missing.length}일 치를 기다리고 있습니다`)]
      : missing.map((d) => row(md(d), "기다리고 있습니다"));
  return {
    key: `late:${source}`,
    group: "지금 값",
    q,
    first: last ? `${name}의 평일 ${missing.length}일 치가 아직 들어오지 않았습니다.` : `최근 한 달 동안 받은 ${name}${source === "china" ? "가" : source === "kamis" ? "이" : "가"} 없습니다.`,
    rest: `${last ? `마지막으로 받은 ${md(last)} 값을 보여 드리고 있습니다. ` : ""}늦어지는 까닭은 저장한 자료로는 알 수 없습니다. 누락 후보는 자동으로 다시 조회합니다.`,
    evidence: {
      title: name,
      sub: "받은 날과 상태",
      columns: [{ label: "날짜" }, { label: "상태", text: true }],
      rows: last ? [row(md(last), "받았습니다"), ...owed] : [row("최근 한 달", "기다리고 있습니다")],
      source: "자료 상태",
    },
    next: ["late", "src"],
  };
}

/** 진샹 종합 일반 혼급 quotes up to the reference day, when the table still shows the last one. */
export function jinxiangQuotes(input: DashboardInput): ChinaPoint[] {
  const points = input.jinxiangHistory.filter((r) => r.price_date <= input.date).map((r) => chinaPoint(r, input.fx));
  return (points.at(-1)?.date ?? "") >= addDays(input.date, -QUOTE_DAYS) ? points : [];
}

export function fixedQuestions(input: DashboardInput, view: DashboardView, extra: AskExtra): FixedQuestion[] {
  const { date } = input;
  const drafts: (Draft | null)[] = [];
  const recent = <T extends { date: string }>(points: T[], days: number) => ((points.at(-1)?.date ?? "") >= addDays(date, -days) ? points : []);

  const jinxiang = jinxiangQuotes(input).filter((p) => p.krw != null);
  const jxWon = jinxiang.map((p) => ({ date: p.date, value: p.krw! }));
  const at = recent(atSeries({ date, ...extra }, "깐마늘", "국산"), WINDOW_DAYS);
  const kamis = recent(kamisSeries(input, "258", "", "wholesale"), WINDOW_DAYS);
  const months = importMonths(date, input.customsMonths, null);

  // ── 지금 값 ──
  drafts.push(...view.late.map(lateDraft));

  const now = jinxiang.at(-1);
  const then = now && baseline(jinxiang, now.date, 7);
  const why = now && then ? whyDraft("진샹 일반 혼급", now, then, "일주일") : null;
  if (why) {
    drafts.push({
      key: "why",
      group: "지금 값",
      q: why.dir === "flat" ? "진샹 일반 혼급은 왜 그대로인가요?" : `진샹 일반 혼급은 왜 ${why.dir === "up" ? "올랐" : "내렸"}나요?`,
      ...why,
      next: ["lyjx", "krw", "grade"],
    });
  }

  const place = standing(at);
  if (place?.word) {
    const same = place.days - place.cheaper - place.dearer - 1;
    drafts.push({
      key: "dear",
      group: "지금 값",
      q: "지금 깐마늘 도매가는 비싼 편인가요?",
      first: `지난 1년 가운데 ${place.word}입니다.`,
      rest: `저장된 자료는 ${ymd(place.start)}부터 ${ymd(place.now.date)}까지입니다. 거래가 있던 ${place.days}일 가운데 지금보다 쌌던 날이 ${place.cheaper}일, 비쌌던 날이 ${place.dearer}일${same ? `, 같았던 날이 ${same}일` : ""}입니다.`,
      evidence: {
        title: "국산 깐마늘 도매가, 지난 1년",
        sub: `${ymdShort(place.start)}~${ymdShort(place.now.date)} 중 마감된 거래일 ${place.days}일, 1kg 값`,
        columns: [{ label: "구분" }, { label: "날짜" }, { label: "원/kg" }],
        rows: [
          { cells: [c("가장 비쌌던 날"), c(ymdShort(place.high.date)), figure(fmt(place.high.value))] },
          { cells: [c("지금"), c(ymdShort(place.now.date)), figure(fmt(place.now.value))], hit: true },
          { cells: [c("한가운데 값"), c(""), figure(fmt(place.middle))] },
          { cells: [c("가장 쌌던 날"), c(ymdShort(place.low.date)), figure(fmt(place.low.value))] },
        ],
        source: SOURCE.at,
        go: GO.domestic,
      },
      next: ["lyat", "two"],
    });
  }

  if (view.waiting.length) {
    const daily = view.waiting.map((w) => w.shown).find((s) => s.endsWith(" 값"));
    drafts.push({
      key: "late",
      group: "지금 값",
      q: `왜 어떤 값은 ${daily ? daily.replace(/ 값$/, "") : (view.waiting[0].shown.match(/\d+월/)?.[0] ?? "지난")} 것인가요?`,
      first: `${view.waiting.length}가지 값이 새 자료를 기다리고 있습니다.`,
      rest: "표에 자료별 마지막 기준일을 적었습니다. 날짜가 없는 항목은 최근 자료가 없습니다. 지연 원인은 저장된 자료로 확인할 수 없습니다.",
      evidence: {
        title: "아직 기다리는 자료",
        sub: "자료별 마지막 기준일과 수집 상태",
        columns: [{ label: "자료" }, { label: "수집 상태", text: true }],
        rows: view.waiting.map((w) => ({ cells: [c(w.name, { note: w.shown }), c(w.reason)] })),
        source: "자료 상태",
      },
      next: ["src", "imp"],
    });
  }

  const a = at.at(-1);
  const k = kamis.at(-1);
  if (a && k) {
    drafts.push({
      key: "two",
      group: "지금 값",
      q: "깐마늘 도매가가 왜 표마다 다른가요?",
      first: "값을 모으는 방법이 달라서입니다.",
      rest: "aT는 도매시장에서 실제로 거래된 금액을 거래량으로 나눈 평균이고, KAMIS는 도매시장에 나가 조사한 가격입니다.",
      evidence: {
        title: "국산 깐마늘 도매가 두 가지",
        sub: "1kg 값",
        columns: [{ label: "출처" }, { label: "날짜" }, { label: "원/kg" }],
        rows: [
          { cells: [c("도매시장 거래가", { note: "aT" }), c(md(a.date)), figure(fmt(a.value))] },
          { cells: [c("조사 가격", { note: "KAMIS" }), c(md(k.date)), figure(fmt(k.value))] },
        ],
        source: "aT, KAMIS",
        go: GO.domestic,
      },
      next: ["dear", "src", "lyat"],
    });
  }

  // ── 지난 값 ──
  const lyat = pastDraft("국산 깐마늘 도매가", at, SOURCE.at, GO.domestic);
  if (lyat) drafts.push({ key: "lyat", group: "지난 값", q: "작년 이맘때 깐마늘 도매가는 얼마였나요?", ...lyat, next: ["dear", "lyjx", "two"] });
  const lyjx = pastDraft("진샹 일반 혼급", jxWon, SOURCE.china, GO.china);
  if (lyjx) drafts.push({ key: "lyjx", group: "지난 값", q: "작년 이맘때 진샹 일반 혼급은 얼마였나요?", ...lyjx, next: ["why", "krw"] });

  if (months.shown) {
    const { shown } = months;
    const confirmed = new Set(input.customsMonths.filter((m) => m.confirmed).map((m) => m.ym));
    const tons = (ym: string) => (confirmed.has(ym) ? extra.totals.filter((t) => t.ym === ym).reduce((s, t) => s + Number(t.weight_kg), 0) / 1000 : 0);
    const listed = [0, -1, -2].map((n) => addMonths(shown, n)).filter((ym) => tons(ym) > 0);
    if (listed[0] === shown) {
      const diff = moved(tons(shown), tons(addMonths(shown, -12)));
      const lastMonth = addMonths(monthOf(input.today), -1);
      drafts.push({
        key: "imp",
        group: "지난 값",
        q: "지난달에는 마늘이 얼마나 들어왔나요?",
        first: `${monthOnly(shown)}에 ${fmt(tons(shown))}톤이 들어왔습니다.`,
        rest: `${!diff ? "1년 전 같은 달의 자료는 없습니다." : diff.dir === "flat" ? "1년 전 같은 달과 거의 같습니다." : `1년 전 같은 달보다 ${pctOf(diff)} ${diff.dir === "up" ? "늘었" : "줄었"}습니다.`}${
          shown < lastMonth ? ` 지난달인 ${monthOnly(lastMonth)} 자료는 아직 나오지 않았습니다.` : ""
        }`,
        evidence: {
          title: "마늘 수입량",
          sub: "모든 수출국과 품목을 더한 값",
          columns: [{ label: "달" }, { label: "톤" }, { label: "1년 전보다" }],
          rows: listed.map((ym, i) => {
            const before = tons(addMonths(ym, -12));
            return { cells: [c(ymLabel(ym)), figure(fmt(tons(ym))), before ? changeCell(tons(ym), before) : c("자료 없음")], hit: i === 0 };
          }),
          source: SOURCE.customs,
          go: GO.imports,
        },
        next: ["when", "two", "src"],
      });
    }
    // a month's figures are settled around the 15th of the next one
    const thisMonth = monthOf(input.today);
    const due = (ym: string) => `${ymLabel(addMonths(ym, 1)).replace(`${thisMonth.slice(0, 4)}년 `, "")} 15일쯤`;
    drafts.push({
      key: "when",
      group: "지난 값",
      q: "이번 달 수입 통계는 언제 나오나요?",
      first: `${monthOnly(addMonths(thisMonth, 1))} 15일쯤 나옵니다.`,
      rest: `관세청이 매달 15일쯤 지난달 자료를 확정합니다. 지금은 ${monthOnly(shown)} 자료까지 나와 있습니다.`,
      evidence: {
        title: "수입 통계가 나오는 때",
        sub: null,
        columns: [{ label: "달" }, { label: "나오는 때", text: true }],
        rows: monthRange(shown, thisMonth)
          .slice(-4)
          .map((ym) => ({
            cells: [c(`${monthOnly(ym)}분`), c(ym === shown ? `${due(ym)} (나왔습니다)` : ym <= months.expected ? `${due(ym)} (아직 나오지 않았습니다)` : due(ym))],
            hit: ym === thisMonth,
          })),
        source: SOURCE.customs,
        go: GO.imports,
      },
      next: ["imp", "src"],
    });
  }

  // ── 뜻과 계산 ──
  const grades = view.china.find((r) => r.key === "jinxiang")?.grades;
  drafts.push({
    key: "grade",
    group: "뜻과 계산",
    q: "등급마다 무엇이 다른가요?",
    first: "마늘 알의 크기로 나눈 것입니다.",
    rest: "깐마늘용 원료, 일반 혼급, 좋은 혼급, 중대 혼급 순서로 알이 커지고 값도 대체로 높아집니다. 묵은 마늘 혼급만 지난해에 거둔 마늘입니다.",
    evidence: {
      title: "중국 산지 등급",
      sub: "알이 작은 것부터, 묵은 마늘은 맨 뒤",
      columns: [{ label: "등급" }, { label: "날짜" }, { label: "진샹, 원/kg" }],
      rows: GRADES.map((g) => {
        const cell = grades?.[g.key];
        return cell?.kind === "price" && cell.krwPerKg != null ? { cells: [c(g.ko, { note: g.cn }), c(md(cell.date)), figure(fmt(cell.krwPerKg))] } : { cells: [c(g.ko, { note: g.cn }), c(""), c("자료 없음")] };
      }),
      source: SOURCE.china,
      go: GO.china,
    },
    next: ["krw", "why"],
  });

  if (now) {
    drafts.push({
      key: "krw",
      group: "뜻과 계산",
      q: "중국 값을 원/kg으로 어떻게 바꾸나요?",
      first: "최저와 최고의 가운데 값에 2를 곱하고, 그날 환율을 곱합니다.",
      rest: "1근이 500g이라 2를 곱해야 1kg 값이 됩니다.",
      evidence: {
        title: "진샹 일반 혼급으로 계산하면",
        sub: md(now.date),
        columns: [{ label: "순서" }, { label: "값" }],
        rows: [
          { cells: [c("최저와 최고", { note: "1근에" }), c(`${fmt(now.low, 2)}–${fmt(now.high, 2)}위안`)] },
          { cells: [c("가운데 값 × 2", { note: "1kg에" }), c(`${fmt(now.mid * 2, 2)}위안`)] },
          { cells: [c("원/위안 환율", { note: "1위안에" }), c(`${fmt(now.rate!, 2)}원`)] },
          { cells: [c("1kg 값"), figure(won(now.krw!))], hit: true },
        ],
        source: SOURCE.china,
        go: GO.china,
      },
      next: ["grade", "why"],
    });
  }

  drafts.push({
    key: "src",
    group: "뜻과 계산",
    q: "자료는 어디서 오고 언제 바뀌나요?",
    first: "6곳에서 매일 아침 새 자료를 받아 옵니다.",
    rest: "아침 7시에 받기 시작하고, 그때 없던 자료는 올라오는 대로 채웁니다.",
    evidence: {
      title: "자료를 주는 곳",
      sub: null,
      columns: [{ label: "자료" }, { label: "바뀌는 때", text: true }],
      rows: [
        ["중국 산지 시세", "大蒜网", "날마다"],
        ["도매시장 거래가", "aT", "장이 선 다음 날"],
        ["도·소매 조사 가격", "KAMIS", "평일, 하루 이틀 뒤"],
        ["수입 통계", "관세청", "매달 15일쯤"],
        ["환율", "한국은행", "평일마다"],
        ["중국 수급표", "중국 농업농촌부", "몇 달에 한 번"],
      ].map(([name, note, when]) => ({ cells: [c(name, { note }), c(when)] })),
      source: "자료 상태",
    },
    next: ["late", "when"],
  });
  drafts.push({
    key: "how",
    group: "뜻과 계산",
    q: "지난 날짜는 어떻게 보나요?",
    first: "아침 화면 위쪽에서 날짜를 바꾸시면 됩니다.",
    rest: "휴대폰은 ‘메뉴’를 누르면 날짜 칸이 나오고, PC는 오른쪽 위 ‘기준일’입니다. 비교하는 때는 ‘하루 전보다·일주일 전보다·1년 전보다’ 단추로 바꿉니다.",
    evidence: null,
    next: ["lyat", "late"],
  });

  const ready = drafts.filter((d): d is Draft => !!d).sort((x, y) => GROUPS.indexOf(x.group) - GROUPS.indexOf(y.group));
  const byKey = new Map(ready.map((d) => [d.key, d.q]));
  return ready.map(({ key, group, q, first, rest, evidence, next }) => {
    const others = [...next, "src", "grade", "how"].filter((n, i, all) => n !== key && byKey.has(n) && all.indexOf(n) === i);
    return { key, group, q, answer: { first, rest, evidence, next: others.slice(0, Math.max(2, Math.min(3, next.filter((n) => byKey.has(n)).length))).map((n) => byKey.get(n)!), by: "code" } };
  });
}

/** The three questions on the morning screen: a source that is overdue first. */
export function curious(questions: FixedQuestion[]): FixedQuestion[] {
  const late = questions.filter((q) => q.key.startsWith("late:")).map((q) => q.key);
  const usual = late.length ? ["why", "lyat"] : ["why", "dear", "lyat"];
  return [...late, ...usual, "two", "imp", "grade", "src"]
    .flatMap((key) => questions.find((q) => q.key === key) ?? [])
    .slice(0, 3);
}
