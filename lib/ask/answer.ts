// One free question from start to end: a model picks what to look up, code
// looks it up and draws the table, a model writes, code checks.

import type { SupabaseClient } from "@supabase/supabase-js";

import { loadDashboard } from "@/lib/dashboard/load";
import { type DashboardInput, buildDashboard } from "@/lib/dashboard/model";

import { AiError, type Ask } from "./ai";
import { fixedQuestions } from "./fixed";
import { NO_EXTRA, loadAskExtra } from "./load";
import { type Desk, look, notUnderstood } from "./look";
import { PLAN_AGAIN, type Plan, type Turn, planMessages, readPlan } from "./plan";
import type { Answer, Evidence } from "./types";
import { sentences } from "./words";
import { checkWriting, tidy, writeMessages } from "./write";

export type Status = "answered" | "refused" | "plain" | "unclear" | "failed" | "exhausted";
export type Progress =
  | { type: "find" }
  /** The rows are in; only the sentences are still to come. */
  | { type: "write"; evidence: Evidence }
  | { type: "done"; status: "answered" | "refused" | "plain" | "unclear" | "exhausted"; answer: Answer }
  | { type: "stopped"; status: "failed" | "exhausted" };

export const PLAIN = { first: "자료는 찾았지만 문장으로 쓰지 못했습니다.", rest: "찾은 값은 아래 표와 같습니다." };

// Both models think before they write, and that counts too.
const PLAN_TOKENS = 1200;
const WRITE_TOKENS = 1500;

/** The morning's rows and the fixed answers, which some free questions come down to. */
export async function openDesk(db: SupabaseClient, now = new Date()): Promise<Desk> {
  const input: DashboardInput = await loadDashboard(db, { cmp: "w1", ym: null, country: null }, now);
  const extra = await loadAskExtra(db, input).catch((e) => {
    console.error("ask:", e);
    return NO_EXTRA;
  });
  const view = buildDashboard(input);
  return { db, today: input.today, input, view, fixed: fixedQuestions(input, view, extra) };
}

/** What went on inside, for the eval only. */
export type Trace = { plan?: Plan | null; drafts: { text: string; problems: string[] }[] };

export async function* answer(ask: Ask, opening: Promise<Desk>, question: string, turns: Turn[], today: string, signal?: AbortSignal, trace?: Trace): AsyncGenerator<Progress> {
  opening.catch(() => {}); // awaited below, after the model has read the question
  try {
    const plan = await pick(ask, question, turns, today, signal);
    if (trace) trace.plan = plan;
    yield { type: "find" };
    const desk = await opening;
    const found = plan ? await look(desk, plan) : notUnderstood(desk);
    if (found.kind === "said") {
      yield { type: "done", status: found.status, answer: found.answer };
      return;
    }
    const { evidence, facts, next } = found;
    yield { type: "write", evidence };

    let retry: { text: string; problems: string[] } | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      let text: string;
      try {
        text = tidy(await ask(writeMessages(question, facts, retry), { maxTokens: WRITE_TOKENS, signal }));
      } catch (e) {
        if (e instanceof AiError && e.reason === "exhausted") {
          yield { type: "done", status: "exhausted", answer: { ...PLAIN, evidence, next, by: "none" } };
          return;
        }
        // the rows are already worth showing
        report(e);
        break;
      }
      const problems = checkWriting(text, facts, today);
      trace?.drafts.push({ text, problems });
      if (!problems.length) {
        const [first, ...rest] = sentences(text);
        yield { type: "done", status: "answered", answer: { first, rest: rest.join(" "), evidence, next, by: "ai" } };
        return;
      }
      retry = { text, problems };
    }
    yield { type: "done", status: "plain", answer: { ...PLAIN, evidence, next, by: "none" } };
  } catch (e) {
    report(e);
    yield { type: "stopped", status: e instanceof AiError && e.reason === "exhausted" ? "exhausted" : "failed" };
  }
}

async function pick(ask: Ask, question: string, turns: Turn[], today: string, signal?: AbortSignal): Promise<Plan | null> {
  const messages = planMessages(question, turns, today);
  const reply = await ask(messages, { maxTokens: PLAN_TOKENS, signal });
  const plan = readPlan(reply, today, question);
  if (plan) return plan;
  return readPlan(await ask([...messages, { role: "assistant", content: reply }, { role: "user", content: PLAN_AGAIN }], { maxTokens: PLAN_TOKENS, signal }), today, question);
}

/** Never the question: only what kind of trouble it was. */
const report = (e: unknown) => console.error("ask:", e instanceof AiError ? e.message : e instanceof Error ? e.name : "error");
