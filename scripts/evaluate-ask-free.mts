// Run only after confirming Workers Free in the account dashboard.
// bun scripts/evaluate-ask-free.mts --workers-free gemma|oss [1|2|3]
// Output is JSONL for human evidence review. Never use a model as a judge.
import { readFileSync } from "node:fs";
import { cloudflare, type Usage } from "../lib/ask/ai";
import { answer, openDesk, type Progress, type Trace } from "../lib/ask/answer";
import { FREE_ASK_MODELS } from "../lib/ask/config";
import { FIXTURE_NOW, fakeDb, fixtureTables } from "../lib/ask/fixture";
import type { Answer } from "../lib/ask/types";

const [, , confirmation, choice, repetitions = "1"] = process.argv;
if (confirmation !== "--workers-free" || !["gemma", "oss"].includes(choice) || !/^[123]$/.test(repetitions)) {
  throw new Error("Workers Free 확인 후 gemma 또는 oss와 1~3회 중 반복 횟수를 선택하세요.");
}
const model = FREE_ASK_MODELS[choice === "gemma" ? 0 : 1];
type Case = { id: string; q: string; expect: string[]; reject: string[] };
const cases: Case[] = readFileSync(new URL("../.claude/hillclimb/garlic-ask/cases.jsonl", import.meta.url), "utf8")
  .trim().split(/\r?\n/).map((line) => JSON.parse(line));
if (cases.length !== 18 || new Set(cases.map((c) => c.id)).size !== cases.length) throw new Error("평가 문항을 확인하세요.");

// Independent expected values from the project evaluation fixture.
const tables = fixtureTables();
const desk = openDesk(fakeDb(tables), FIXTURE_NOW);
const won = (n: number) => Math.round(n).toLocaleString("ko-KR");

/** Expected figures, worked out from the rows here and not by the code under test. */
const jinxiang = (d: string) => {
  const r = tables.china_grade_prices.find((x) => x.price_date === d && x.region === "jinxiang" && x.grade === "ybhj")!;
  const fx = tables.fx_rates.filter((x) => x.currency === "CNY" && String(x.rate_date) <= d).at(-1)!;
  return won((Number(r.low) + Number(r.high)) * Number(fx.krw));
};
const complete = new Set(tables.at_days.filter((x) => x.complete).map((x) => x.trade_date));
const peeled = tables.at_daily.filter((x) => x.item_group === "깐마늘" && x.origin_group === "국산" && complete.has(x.trade_date)).map((x) => ({ d: String(x.trade_date), v: Number(x.value_krw) / Number(x.volume_kg) }));
const top = peeled.filter((x) => x.d >= "2026").sort((a, b) => b.v - a.v)[0];
const vietnam = tables.customs_imports.filter((x) => x.country_code === "VN" && ["2026-09", "2026-10", "2026-11"].includes(String(x.ym))).reduce((s, x) => s + Number(x.weight_kg), 0);
const KNOWN: Record<string, string> = {
  JX_NOW: jinxiang("2026-12-17"),
  AT_TUE: won(peeled.find((x) => x.d === "2026-12-08")!.v),
  AT_LAST_YEAR: won(peeled.find((x) => x.d === "2025-12-15")!.v),
  AT_TOP: won(top.v),
  AT_TOP_DAY: `${Number(top.d.slice(5, 7))}월 ${Number(top.d.slice(8))}일`,
  VN_SUM: (vietnam / 1000).toFixed(1),
};

const flat = (a: Answer) => [a.first, a.rest, a.evidence?.title, a.evidence?.sub, ...(a.evidence?.rows.flatMap((r) => r.cells.map((c) => [c.text, c.note, c.change?.text].filter(Boolean).join(" "))) ?? []), a.evidence?.source].filter(Boolean).join("\n");

const compile = (pattern: string) => new RegExp(pattern.replace(/\{(\w+)\}/g, (_, k: string) => KNOWN[k].replace(/[.]/g, "\\.")));
const ready = await desk;
let stopped = false;
let failed = 0;
async function evaluate(c: Case, rep: number) {
  const used: Usage[] = [];
  const ask = cloudflare(model, process.env, (u) => used.push(u));
  if (!ask) throw new Error("Cloudflare 연결 정보 없음");
  const trace: Trace = { drafts: [] };
  const t = performance.now();
  let last: Progress | undefined;
  for await (const p of answer(ask, desk, c.q, [], ready.today, AbortSignal.timeout(52_000), trace)) last = p;
  const ms = Math.round(performance.now() - t);
  const status = last && "status" in last ? last.status : "failed";
  const a = last?.type === "done" ? last.answer : null;
  const text = a ? flat(a) : "";
  const misses = c.expect.filter((s) => !compile(s).test(text));
  const rejects = c.reject.filter((s) => compile(s).test(text));
  const ok = !!a && !misses.length && !rejects.length && status !== "exhausted";
  console.log(JSON.stringify({ model, id: c.id, rep, status, ms, ok, misses, rejects, used, plan: trace.plan, answer: a }));
  if (status === "exhausted" || (status === "failed" && ++failed >= 3)) stopped = true;
}
for (let rep = 1; rep <= Number(repetitions) && !stopped; rep++) {
  for (let i = 0; i < cases.length && !stopped; i += 3) {
    await Promise.all(cases.slice(i, i + 3).map((c) => evaluate(c, rep)));
  }
}
if (stopped) process.exitCode = 2;
