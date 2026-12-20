"use client";

import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { leaveFeedback } from "@/app/ask/actions";
import { StatusMark } from "@/components/dashboard/marks";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ANSWER_TIMEOUT_MS, HISTORY_SHOWN, QUESTION_MAX, sameQuestion } from "@/lib/ask/config";
import { type FixedQuestion, GROUPS, curious } from "@/lib/ask/fixed";
import { type Limit, limitNotice } from "@/lib/ask/limit";
import type { Turn } from "@/lib/ask/plan";
import { readLines } from "@/lib/ask/stream";
import type { Answer, Feedback } from "@/lib/ask/types";
import { md } from "@/lib/dashboard/format";
import { cn } from "@/lib/utils";
import { kstParts } from "@/supabase/functions/_shared/kst.ts";

import { AnswerCard, type Shown } from "./answer-card";
import { leaveForMorning } from "./ask-link";
import { QUESTION_ROW, QuestionMark } from "./question-list";

export type Asked = { id: number; question: string; asked_at: string; answer: Answer; feedback: Feedback | null };

const DRAFT = "ask:draft";
const TURNS = 2;
const EMPTY = "궁금한 점을 적어 주세요.";

type Current = Shown & { about: { id: number } | { key: string } | null };
const fixedAs = (f: FixedQuestion): Current => ({ q: f.q, stage: "done", evidence: null, answer: f.answer, feedback: null, savedOn: null, about: { key: f.key } });
const dayOf = (at: string) => md(kstParts(new Date(at)).date);

/** The question screen: an answer when there is one, the box to ask in, the fixed questions and one's own earlier ones. */
export function AskScreen({ fixed, open, history, limit: limited, free }: { fixed: FixedQuestion[]; open: string | null; history: Asked[]; limit: Limit | null; free: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState<Current | null>(() => ((f) => (f ? fixedAs(f) : null))(fixed.find((f) => f.key === open)));
  const [asked, setAsked] = useState(history);
  const [limit, setLimit] = useState(limited);
  const [text, setText] = useState("");
  const [error, setError] = useState<"empty" | "signed-out" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const running = useRef<AbortController | null>(null);
  const turns = useRef<Turn[]>([]);
  const busy = !!current && ["read", "find", "write"].includes(current.stage);

  const write = (value: string) => {
    setText(value);
    if (value) sessionStorage.setItem(DRAFT, value);
    else sessionStorage.removeItem(DRAFT);
  };
  // what was being written when the login ran out, or before a look at another screen
  useEffect(() => {
    const draft = sessionStorage.getItem(DRAFT);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser has it, so it cannot be rendered on the server
    if (draft) setText(draft);
    return () => running.current?.abort();
  }, []);
  // a question that starts or opens is read out first, from the top of the screen
  const moveTo = useRef(open != null);
  useEffect(() => {
    if (!moveTo.current) return;
    moveTo.current = false;
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  });

  const show = (c: Current) => {
    running.current?.abort();
    setError(null);
    moveTo.current = true;
    setCurrent(c);
    if (c.answer) remember(c.q, c.answer);
  };
  const remember = (q: string, a: Answer) => {
    const about = a.evidence ? ` (찾은 자료: ${a.evidence.title}${a.evidence.sub ? `, ${a.evidence.sub}` : ""})` : "";
    turns.current = [...turns.current, { q, a: a.first + about }].slice(-TURNS);
  };

  async function askFree(q: string) {
    const before = current;
    // asked again, a question does not go on from its own earlier answer
    turns.current = turns.current.filter((t) => t.q !== q);
    show({ q, stage: "read", evidence: null, answer: null, feedback: null, savedOn: null, about: null });
    const own = new AbortController();
    running.current = own;
    const late = setTimeout(() => own.abort("late"), ANSWER_TIMEOUT_MS);
    const update = (change: Partial<Current>) => running.current === own && setCurrent((c) => c && { ...c, ...change });
    let ended = false;
    let id = 0;
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, turns: turns.current }), signal: own.signal });
      if (res.status === 401) {
        ended = true;
        setCurrent(before);
        write(q);
        setError("signed-out");
        return;
      }
      if (!res.ok || !res.body) return;
      await readLines(res.body, (line) => {
        if (line.type === "id") id = line.id;
        else if (line.type === "find") update({ stage: "find" });
        else if (line.type === "write") update({ stage: "write", evidence: line.evidence });
        else if (line.type === "done") {
          ended = true;
          update({ stage: "done", answer: line.answer, about: { id } });
          if (line.status === "exhausted") setLimit("ai");
          remember(q, line.answer);
          setAsked((list) => [{ id, question: q, asked_at: new Date().toISOString(), answer: line.answer, feedback: null }, ...list].slice(0, HISTORY_SHOWN));
        } else if (line.type === "limit" || line.status === "exhausted") {
          ended = true;
          setLimit(line.type === "limit" ? line.limit : "ai");
          setCurrent(before);
          write(q);
          window.scrollTo({ top: 0, behavior: "instant" });
        }
      });
    } catch {
      // the network, or the minute is up: said below
    } finally {
      clearTimeout(late);
      // a question left for another one says nothing more
      if (!ended && (!own.signal.aborted || own.signal.reason === "late")) update({ stage: "broken" });
    }
  }

  const ask = (q: string) => {
    const known = fixed.find((f) => sameQuestion(f.q, q));
    if (known) show(fixedAs(known));
    else if (free && !limit) void askFree(q);
  };
  const submit = () => {
    const q = text.trim();
    if (busy) return;
    if (!q) {
      setError("empty");
      box.current?.focus();
      return;
    }
    write("");
    ask(q);
  };

  const notice = limit && limitNotice(limit, new Date());
  const suggestions = current?.stage === "broken" ? curious(fixed).map((f) => f.q) : (current?.answer?.next ?? []);
  const list = (
    <section className="grid gap-3.5">
      <h2 className="px-0.5 text-lg font-bold">이런 것을 물어볼 수 있습니다</h2>
      <Card className="gap-0 py-0 text-base">
        {GROUPS.map((g) => (
          <div key={g} className="not-first:border-t">
            <h3 className="px-4 pt-3.5 pb-1 text-sm font-semibold text-muted-foreground">{g}</h3>
            <ul>
              {fixed
                .filter((f) => f.group === g)
                .map((f) => (
                  <li key={f.key} className="not-first:border-t">
                    <button type="button" className={QUESTION_ROW} onClick={() => show(fixedAs(f))}>
                      {f.q}
                      <QuestionMark />
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </Card>
    </section>
  );
  const listFirst = !free && !current;

  return (
    <>
      <Link
        href="/"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
          e.preventDefault();
          router.push(leaveForMorning());
        }}
        className="mt-1.5 -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg pr-2 font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring pc:mt-3.5"
      >
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2.5} aria-hidden className="size-5" />
        아침 화면으로
      </Link>
      <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight">질문하기</h1>
      <p className="mt-0.5 mb-3.5 text-sm text-muted-foreground">저장해 둔 마늘 시세와 수입 자료에서 찾아 답합니다.</p>
      <div className="grid grid-cols-1 items-start gap-x-6 gap-y-5.5 pc:grid-cols-[minmax(0,1fr)_356px]">
        <div className="grid min-w-0 gap-3.5">
          {current ? (
            <AnswerCard
              shown={current}
              next={suggestions}
              headingRef={heading}
              onAsk={ask}
              onAgain={free && !limit ? () => void askFree(current.q) : undefined}
              onFeedback={(feedback) => {
                const about = current.about;
                setCurrent({ ...current, feedback });
                if (!about) return;
                if ("id" in about) setAsked((l) => l.map((a) => (a.id === about.id ? { ...a, feedback } : a)));
                void leaveFeedback(about, feedback).catch(() => {});
              }}
            />
          ) : null}
          {listFirst ? list : null}
          {!free ? null : notice ? (
            <Alert role="status" className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2.5 rounded-2xl border-warning-border bg-warning-surface text-base">
              <StatusMark waiting />
              <div>
                <AlertTitle className="font-bold">{notice.title}</AlertTitle>
                <AlertDescription className="text-base text-foreground">{notice.text}</AlertDescription>
              </div>
            </Alert>
          ) : (
            <Card className="gap-0 px-4 pt-3.5 pb-4 text-base">
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                <label htmlFor="question" className="mb-2 block font-bold">
                  {current ? "다른 것 물어보기" : "무엇이 궁금하신가요?"}
                </label>
                <Textarea
                  id="question"
                  ref={box}
                  rows={2}
                  maxLength={QUESTION_MAX}
                  value={text}
                  disabled={busy}
                  placeholder="예: 3월 둘째 주 깐마늘 도매가는 얼마였나요?"
                  aria-invalid={error === "empty" || undefined}
                  aria-describedby={error ? "question-error" : "question-note"}
                  className="min-h-19 text-lg md:text-lg"
                  onChange={(e) => {
                    write(e.target.value);
                    if (error === "empty") setError(null);
                  }}
                  onKeyDown={(e) => {
                    // Enter that ends a Korean syllable is not a send
                    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    submit();
                  }}
                />
                {error ? (
                  <div id="question-error" role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 font-semibold text-warning">
                    {error === "empty" ? (
                      EMPTY
                    ) : (
                      <>
                        로그인이 풀렸습니다. 다시 로그인해 주세요. 적은 질문은 그대로 있습니다.
                        <Link href="/login" className={cn(buttonVariants({ variant: "outline" }), "bg-card font-semibold text-foreground")}>
                          다시 로그인하기
                        </Link>
                      </>
                    )}
                  </div>
                ) : null}
                <div className="mt-2.5 gap-4 pc:flex pc:items-end">
                  <p id="question-note" className="flex-1 text-sm text-muted-foreground">
                    <span className="pc:hidden">
                      자판의 마이크를 누르고 말씀하셔도 됩니다.
                      <br />
                    </span>
                    질문과 직전 두 번의 문답은 Cloudflare로 전송됩니다. 회사 매입가나 거래처 이름은 적지 말아 주세요.
                  </p>
                  <Button type="submit" disabled={busy} className="h-12.5 w-full text-lg font-semibold max-pc:mt-2.5 pc:w-auto pc:min-w-35">
                    물어보기
                  </Button>
                </div>
              </form>
            </Card>
          )}
        </div>
        <div className="grid min-w-0 content-start gap-5.5">
          {listFirst ? null : list}
          {free || asked.length ? (
            <section className="grid gap-3.5">
              <h2 className="px-0.5 text-lg font-bold">내가 물어본 것</h2>
              {asked.length ? (
                <Card className="gap-0 py-0 text-base">
                  <ul>
                    {asked.map((a) => (
                      <li key={a.id} className="not-first:border-t">
                        <button
                          type="button"
                          className={QUESTION_ROW}
                          onClick={() => show({ q: a.question, stage: "done", evidence: null, answer: a.answer, feedback: a.feedback, savedOn: dayOf(a.asked_at), about: { id: a.id } })}
                        >
                          <span className="min-w-0 wrap-anywhere">
                            {a.question}
                            <span className="block text-sm font-normal text-muted-foreground">{dayOf(a.asked_at)}에 물어봄</span>
                          </span>
                          <QuestionMark />
                        </button>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : (
                <p className="px-0.5 text-muted-foreground">아직 직접 물어보신 것이 없습니다.</p>
              )}
              <p className="px-0.5 text-sm text-muted-foreground">물어본 내용은 90일 동안 보관합니다. 답을 고치기 위해 서비스를 관리하는 사람도 볼 수 있습니다.</p>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
