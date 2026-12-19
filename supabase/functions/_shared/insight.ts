// The morning insight: code works out the facts, a model explains them, and
// code checks the text again before anyone sees it.

import { baselineFor, change, fmt, latestOnOrBefore } from "./compare.ts";
import { addDays, lastWeekday } from "./kst.ts";
import { JIN_PER_KG } from "./catalog.ts";

// ───────────── facts ─────────────

/** What the insight is written from. Series are sorted by date and end at the reference day. */
export type InsightRows = {
  /** The reference day (기준일): the latest day any daily source has data for. */
  date: string;
  /** 진샹 일반 혼급, 위안/근. */
  china: { date: string; low: number; high: number }[];
  /** 원/위안. */
  fx: { date: string; krw: number }[];
  /** 국산 깐마늘 at the national wholesale markets, complete days only. */
  wholesale: { date: string; kg: number; krw: number }[];
  /** 국산 깐마늘 retail, 원/kg. */
  retail: { date: string; krw: number }[];
  imports: { ym: string; peeled: Trade; peeledLastYear: Trade; totalKg: number; totalKgLastYear: number } | null;
  supply: { meeting: string; forecast_year: number | null; production: number | null; opening_stock: number | null; closing_stock: number | null } | null;
};
type Trade = { kg: number; usd: number };

type Period = "day" | "week" | "year";
type Subject = "origin" | "cost" | "fx" | "wholesale" | "retail" | "importPrice" | "importVolume" | "stock";
export type Fact = {
  key: `${Subject}.${Period}`;
  subject: Subject;
  period: Period;
  dir: "up" | "down" | "flat";
  /** The line the model is given; every figure in the text must come from one. */
  text: string;
  /** Today's value in words, for the default sentence. */
  now: string;
  /** Wording the text must carry when it quotes this fact: the month or day of an older figure. */
  must?: string;
};
export type InsightText = { headline: string; points: { change: string; meaning: string }[] };

const LABEL: Record<Subject, string> = {
  origin: "중국 진샹 산지 값(일반 혼급, 위안 기준)",
  cost: "들여오는 원가(진샹 산지 값을 그날 환율로 바꾼 원화 값)",
  fx: "원/위안 환율",
  wholesale: "국산 깐마늘 도매가(전국 도매시장)",
  retail: "국산 깐마늘 소매가",
  importPrice: "중국산 깐마늘 수입 단가(달러 기준)",
  importVolume: "마늘 수입량(모든 나라)",
  stock: "중국 연말 재고 전망",
};
const PERIOD: Record<Period, string> = { day: "하루 전", week: "일주일 전", year: "1년 전" };
const DIR_WORD = { up: "오름", down: "내림", flat: "거의 같음" } as const;

/** A baseline may be this much older than its period (a weekend or a holiday); past that the period's name would be wrong. */
const BASELINE_SLACK_DAYS = 3;

const mdPlain = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;

export function buildFacts(rows: InsightRows): Fact[] {
  const facts: Fact[] = [];
  const add = (subject: Subject, period: Period, now: number, base: number | null | undefined, words: { now: string; detail: string; must?: string; than?: string }) => {
    const c = change(now, base);
    if (!c) return;
    const size = c.dir === "flat" ? DIR_WORD.flat : `${c.text.slice(2)} ${DIR_WORD[c.dir]}`;
    facts.push({ key: `${subject}.${period}`, subject, period, dir: c.dir, now: words.now, must: words.must, text: `${LABEL[subject]}: ${words.than ?? PERIOD[period]}보다 ${size} (${words.detail})` });
  };

  /** Day and week changes of a daily series, each with the two days compared. */
  const daily = (subject: Subject, points: { date: string; v: number }[], unit: (v: number) => string, expected: string) => {
    const cur = latestOnOrBefore(points, rows.date);
    if (!cur) return;
    for (const [period, days] of [["day", 1], ["week", 7]] as const) {
      const prev = baselineFor(points, cur.date, days);
      if (!prev || prev.date < addDays(cur.date, -days - BASELINE_SLACK_DAYS)) continue;
      const span = `${mdPlain(prev.date)} → ${mdPlain(cur.date)}`;
      add(subject, period, cur.v, prev.v, {
        now: unit(cur.v),
        detail: period === "week" ? `${span}, ${unit(prev.v)} → ${unit(cur.v)}` : span,
        must: cur.date < expected ? mdPlain(cur.date) : undefined,
      });
    }
  };

  const mids = rows.china.map((r) => ({ date: r.date, v: (r.low + r.high) / 2 }));
  const inKrw = mids.flatMap((p) => {
    const rate = latestOnOrBefore(rows.fx, p.date);
    return rate ? [{ date: p.date, v: p.v * JIN_PER_KG * rate.krw }] : [];
  });
  const won = (v: number) => `1kg에 ${fmt(Math.round(v))}원`;
  const weekday = lastWeekday(rows.date);
  daily("origin", mids, (v) => `1근에 ${fmt(v, 2)}위안`, rows.date);
  daily("cost", inKrw, won, rows.date);
  daily("fx", rows.fx.map((r) => ({ date: r.date, v: r.krw })), (v) => `1위안에 ${fmt(v, 2)}원`, weekday);
  daily("wholesale", rows.wholesale.filter((r) => r.kg > 0).map((r) => ({ date: r.date, v: r.krw / r.kg })), won, weekday);
  daily("retail", rows.retail.map((r) => ({ date: r.date, v: r.krw })), won, weekday);

  const im = rows.imports;
  if (im) {
    const month = `${Number(im.ym.slice(5, 7))}월`;
    const when = { must: month, than: `작년 ${month}` };
    const price = (t: Trade) => (t.kg > 0 ? t.usd / t.kg : null);
    const now = price(im.peeled);
    if (now != null) add("importPrice", "year", now, price(im.peeledLastYear), { ...when, now: `1kg에 ${fmt(now, 2)}달러`, detail: `${month} 확정 통계, 1kg에 ${fmt(now, 2)}달러` });
    const tons = `${fmt(Math.round(im.totalKg / 1000))}톤`;
    add("importVolume", "year", im.totalKg, im.totalKgLastYear, { ...when, now: tons, detail: `${month} 확정 통계, ${tons}` });
  }
  const s = rows.supply;
  if (s?.closing_stock != null && s.opening_stock != null) {
    const meeting = `${s.meeting.slice(0, 4)}년 ${Number(s.meeting.slice(5, 7))}월`;
    add("stock", "year", s.closing_stock, s.opening_stock, {
      must: `${Number(s.meeting.slice(5, 7))}월`,
      now: `${fmt(s.closing_stock)}만 톤`,
      than: "연초",
      detail: `중국 정부가 ${meeting}에 낸 ${s.forecast_year ?? s.meeting.slice(0, 4)}년 전망, ${fmt(s.opening_stock)}만 톤 → ${fmt(s.closing_stock)}만 톤`,
    });
  }
  return facts;
}

// ───────────── writing ─────────────

const PROMPT = `너는 중국산 마늘을 들여와 국내에 파는 회사 대표에게 아침 시황을 풀이해 주는 직원이다. 대표는 50–70대이고, 숫자표는 바로 아래 화면에서 이미 본다.
네 일은 숫자를 다시 읽어 주는 것이 아니라, 여러 자료를 이어 보면 무엇을 알 수 있는지 말해 주는 것이다.
- headline: 오늘 자료를 한데 묶어 본 결론 한 문장 (40자 안팎, 숫자 없이).
- points: 정확히 2개. 서로 다른 이야기를 한다. 각각
  - change: 근거가 되는 변화 한 문장. 퍼센트는 많아야 2개.
  - meaning: 그 변화 때문에 들여오는 원가, 국내에서 받는 값, 앞으로의 물량 가운데 무엇이 어떻게 달라지는지 한두 문장. change를 되풀이하지 않는다.
이어 볼 만한 관계:
- 들여오는 원가에는 산지 값과 환율이 함께 들어간다. 둘이 반대로 움직이면 서로 깎아 먹는다.
- 원가와 국내 도매가의 차이가 벌어지거나 좁혀지는지.
- 중국의 연말 재고가 늘면 앞으로 나올 물량이 넉넉해진다.
규칙:
- 두 변화를 견줄 때는 같은 묶음 안의 것끼리만 견준다. 하루 변화와 일주일 변화, 1년 변화를 한 문장에 섞지 않는다.
- 숫자는 자료에 있는 것만 그대로 쓴다. 새로 계산하거나 반올림하지 않는다.
- 자료에 없는 원인을 지어내지 않는다.
- 값이 앞으로 오르거나 내린다고 예측하지 않는다. 짐작은 "~일 수 있습니다"로 쓴다.
- 사라, 팔아라, 미뤄라, 서둘러라 같은 매입·판매 권유는 하지 않는다. 유리하다거나 좋은 때라는 말도 쓰지 않는다.
- "지켜봐야 합니다"로 끝내지 않는다. 무엇에 어떤 영향이 있는지를 쓴다.
- [함께 적을 말]이 붙은 자료를 쓰면 그 말을 같은 문장에 반드시 넣는다.
- 쉬운 우리말로만 쓴다. 영어 낱말, 한자, "마진"·"수익성" 같은 말을 쓰지 않는다. 합쇼체. "일주일 사이", "하루 사이"처럼 언제와 견준 것인지 밝힌다.

자료 (기준일 {date}):
`;

export const INSIGHT_SCHEMA = {
  type: "OBJECT",
  properties: {
    headline: { type: "STRING" },
    points: { type: "ARRAY", items: { type: "OBJECT", properties: { change: { type: "STRING" }, meaning: { type: "STRING" } }, required: ["change", "meaning"] } },
  },
  required: ["headline", "points"],
};

const GROUPS: [Period, string][] = [
  ["week", "일주일 사이의 변화"],
  ["day", "하루 사이의 변화"],
  ["year", "1년 단위 변화"],
];

export function insightPrompt(date: string, facts: Fact[]): string {
  const groups = GROUPS.flatMap(([period, title]) => {
    const own = facts.filter((f) => f.period === period);
    return own.length ? [`[${title}]`, ...own.map((f) => `- ${f.text}${f.must ? ` [함께 적을 말: "${f.must}"]` : ""}`)] : [];
  });
  return PROMPT.replace("{date}", mdPlain(date)) + groups.join("\n");
}

// ───────────── checks ─────────────

type Figure = { n: string; unit: string; at: number };

/** Figures with their units; "1kg에", "1근에" and "1위안에" are part of a price's wording, not figures. */
function figures(text: string): Figure[] {
  const t = text.replace(/1(?=\s*(?:kg|근|위안)(?:에|당))/g, " ").replace(/퍼센트/g, "%");
  return [...t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(만\s*톤|%|위안|원|달러|톤|월|일|년|근|kg)?/g)].map((m) => ({
    n: String(Number(m[1].replace(/,/g, ""))),
    unit: (m[2] ?? "").replace(/\s/g, ""),
    at: m.index,
  }));
}

const CALENDAR = new Set(["월", "일", "년"]);
const UP = /올랐|오르|올라|오른|오름|상승|늘었|늘어|늘고|늘면|늘린|증가|높아|비싸/g;
const DOWN = /내렸|내려|내리|내린|내림|하락|떨어|줄었|줄어|줄고|줄면|줄인|감소|낮아|(?<!비)싸[졌진지]/g;
export const ADVICE =
  /사\s?두|사세요|사야|사는 (?:것|편|게)|사들이|매입(?:하세요|할 때|을 (?:서|미|늘|줄))|구매(?:하세요|할 때)|서두르|서둘|미루|미뤄|파는 (?:것|편|게)|팔아|팔기 좋|파세요|권합|권해|추천|유리|좋은 (?:때|시기|기회)|적기(?!는)|기회입/;
export const FORECAST = /(?:오를|내릴|떨어질|늘어날|줄어들|상승할|하락할|이어질) (?:것|전망|예정)|예상(?:됩|합)|예측(?:됩|합)|전망(?:됩|합)/;
/** Models drop English or Chinese words into Korean text ("offset하여"). */
export const FOREIGN = /[A-Za-z\u4e00-\u9fff]/;
const HEDGED = /수 있|수도 있|(?<!반)면 |겠/;

const SUBJECTS: [Subject[], RegExp][] = [
  [["cost"], /원가|원화로/],
  [["fx"], /환율/],
  [["origin"], /산지/],
  [["wholesale"], /도매/],
  [["retail"], /소매/],
  [["importPrice"], /수입 단가/],
  [["importVolume"], /수입량/],
  [["stock"], /재고/],
];

/** The one subject a clause is about, or null when it names none or several. */
function subjectOf(clause: string): Subject[] | null {
  const about = SUBJECTS.filter(([, re]) => re.test(clause)).map(([subject]) => subject);
  // "원화로 바꾼 산지 값" is the cost, not the price in 위안.
  if (about.length === 2 && about[0][0] === "cost" && about[1][0] === "origin") return about[0];
  return about.length === 1 ? about[0] : null;
}

function periodOf(text: string): Period | null {
  const named = ([["day", /하루|전날|어제/], ["week", /일주일|지난주|한 주/], ["year", /작년|1년|연초/]] as const).filter(([, re]) => re.test(text));
  return named.length === 1 ? named[0][0] : null;
}

const CLAUSE = /,|지만|는데|반면|면서|아도 |어도 /;
/** "4.1% 내린 산지 값": the figure belongs to the words after it. */
const DESCRIBES_NEXT = /^\d[\d.,]*\s*(?:%|퍼센트)\s*(?:내린|오른|떨어진|상승한|하락한|낮아진|높아진|늘어난|줄어든) (?!반면)/;

function directions(text: string): { dir: "up" | "down"; at: number }[] {
  return [...[...text.matchAll(UP)].map((m) => ({ dir: "up" as const, at: m.index })), ...[...text.matchAll(DOWN)].map((m) => ({ dir: "down" as const, at: m.index }))].sort((a, b) => a.at - b.at);
}

/** The direction word a percentage goes with: the next one, or the one just before when none follows. */
function directionOf(sentence: string, at: number, from: number, to: number): "up" | "down" | null {
  const all = directions(sentence);
  return all.find((d) => d.at > at && d.at < to)?.dir ?? all.filter((d) => d.at >= from && d.at < at).at(-1)?.dir ?? null;
}

const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n/).filter(Boolean);

/** Everything wrong with a text; an empty list means it may be shown. */
export function checkInsight(text: InsightText, facts: Fact[]): string[] {
  const shaped =
    typeof text?.headline === "string" && text.headline.trim() && Array.isArray(text.points) && text.points.length === 2 && text.points.every((p) => typeof p?.change === "string" && p.change.trim() && typeof p.meaning === "string" && p.meaning.trim());
  if (!shaped) return ["not a headline with two points"];

  const problems: string[] = [];
  const given = facts.flatMap((f) => [...figures(f.text), ...figures(f.must ?? "")]);
  for (const part of [text.headline, ...text.points.flatMap((p) => [p.change, p.meaning])]) {
    if (ADVICE.test(part)) problems.push(`advice: ${part}`);
    if (FOREIGN.test(part.replace(/\d\s*kg|AI/g, ""))) problems.push(`not Korean: ${part}`);
    if (FORECAST.test(part)) problems.push(`forecast: ${part}`);
    for (const s of sentences(part)) {
      const found = figures(s);
      for (const f of found) if (!given.some((g) => g.n === f.n && (!f.unit || g.unit === f.unit))) problems.push(`number not given: ${f.n}${f.unit}`);

      const pcts = found.filter((f) => f.unit === "%");
      pcts.forEach((f, i) => {
        const all = facts.filter((x) => figures(x.text).some((g) => g.unit === "%" && g.n === f.n));
        const clause = s.slice(pcts[i - 1]?.at ?? 0, f.at).split(CLAUSE).at(-1)!;
        const subject = DESCRIBES_NEXT.test(s.slice(f.at)) ? null : subjectOf(clause);
        const period = periodOf(clause) ?? periodOf(s);
        const own = all.filter((x) => (!subject || subject.includes(x.subject)) && (!period || x.period === period));
        if (all.length && !own.length) problems.push(`another item's figure: ${f.n}% in "${s}"`);
        const dir = directionOf(s, f.at, pcts[i - 1]?.at ?? 0, pcts[i + 1]?.at ?? s.length);
        if (dir && own.length && !own.some((x) => x.dir === dir)) problems.push(`wrong direction: ${f.n}% in "${s}"`);
      });

      for (const f of found) {
        if (!f.unit || CALENDAR.has(f.unit)) continue;
        const own = facts.filter((x) => figures(x.text).some((g) => g.n === f.n && g.unit === f.unit));
        if (own.length && own.every((x) => x.must && !part.includes(x.must))) problems.push(`undated: ${f.n}${f.unit} needs "${own[0].must}"`);
      }

      if (HEDGED.test(s)) continue;
      // Clauses without a percentage: one subject, one direction.
      for (const clause of s.split(CLAUSE)) {
        if (clause.includes("%")) continue;
        const dirs = directions(clause);
        const subject = subjectOf(clause);
        if (!subject || dirs.length !== 1) continue;
        const period = periodOf(clause);
        const own = facts.filter((x) => subject.includes(x.subject) && (!period || x.period === period));
        if (own.length && !own.some((x) => x.dir === dirs[0].dir)) problems.push(`wrong direction: "${clause.trim()}"`);
      }
    }
  }
  return problems;
}

/** The facts a text quotes, by key. When one of these lines changes, the text is out of date. */
export function usedFacts(text: InsightText, facts: Fact[]): Record<string, string> {
  const quoted = figures([text.headline, ...text.points.flatMap((p) => [p.change, p.meaning])].join("\n")).filter((f) => f.unit && !CALENDAR.has(f.unit));
  const used = facts.filter((x) => figures(x.text).some((g) => quoted.some((q) => q.n === g.n && q.unit === g.unit)));
  return Object.fromEntries((used.length ? used : facts).map((f) => [f.key, f.text]));
}

// ───────────── default sentence ─────────────

const DID = { up: "올랐습니다", down: "내렸습니다" } as const;

/** Plain sentences from the facts alone, for a morning without a usable AI text. */
export function fallbackInsight(facts: Fact[]): InsightText | null {
  const say = (subject: Subject, name: string, how = "") => {
    const f = facts.find((x) => x.subject === subject && x.period === "week") ?? facts.find((x) => x.subject === subject);
    if (!f) return null;
    const pct = figures(f.text).find((g) => g.unit === "%");
    const moved = f.dir === "flat" || !pct ? `${PERIOD[f.period]}과 거의 같습니다.` : `${PERIOD[f.period]}보다 ${how}${fmt(Number(pct.n), 1)}% ${DID[f.dir as "up" | "down"]}.`;
    return `${f.must ? `${f.must} 자료입니다. ` : ""}${name} ${f.now}입니다. ${moved}`;
  };
  const lines = [say("cost", "진샹 일반 혼급은", "원화로 "), say("fx", "환율은"), say("wholesale", "국산 깐마늘 도매가는")].filter((l): l is string => !!l);
  if (!lines.length) return null;
  return { headline: lines[0], points: lines.slice(1).map((l) => ({ change: l, meaning: "" })) };
}
