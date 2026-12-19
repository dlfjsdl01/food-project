"use client";

import Link from "next/link";
import type { RefObject } from "react";

import { Cell, Figure, Head, Row, Second } from "@/components/dashboard/data-table";
import { ChangeText, ForwardMark, StatusMark } from "@/components/dashboard/marks";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableHeader } from "@/components/ui/table";
import type { Answer, Evidence, Feedback } from "@/lib/ask/types";
import { cn } from "@/lib/utils";

import { QUESTION_ROW, QuestionMark } from "./question-list";

export type Stage = "read" | "find" | "write" | "done" | "broken";

const STEPS: { stage: Stage; doing: string; done: string }[] = [
  { stage: "read", doing: "질문을 읽고 있습니다", done: "질문을 읽었습니다" },
  { stage: "find", doing: "자료를 찾고 있습니다", done: "자료를 찾았습니다" },
  { stage: "write", doing: "답을 문장으로 쓰고 있습니다", done: "답을 썼습니다" },
];

function Steps({ stage }: { stage: Stage }) {
  const now = STEPS.findIndex((s) => s.stage === stage);
  return (
    <ol role="status" className="grid gap-2 p-4 pc:px-5.5 pc:py-5">
      {STEPS.map((s, i) => (
        <li key={s.stage} aria-current={i === now ? "step" : undefined} className={cn("grid grid-cols-[1.75rem_minmax(0,1fr)] items-center font-medium", i > now && "text-muted-foreground", i === now && "font-bold")}>
          {i < now ? (
            <StatusMark waiting={false} />
          ) : i === now ? (
            <span aria-hidden className="size-5 animate-spin rounded-full border-3 border-border border-t-line-now motion-reduce:[animation-duration:4s]" />
          ) : (
            <span aria-hidden className="ml-1.5 size-2.5 rounded-full bg-border" />
          )}
          {i < now ? s.done : s.doing}
        </li>
      ))}
    </ol>
  );
}

export function EvidenceTable({ evidence: e }: { evidence: Evidence }) {
  return (
    <>
      <section aria-label="근거 표" className="mx-4 mt-3.5 overflow-hidden rounded-xl border pc:mx-5.5">
        <h3 className="px-3.5 pt-2.5 font-bold">{e.title}</h3>
        {e.sub ? <p className="px-3.5 text-sm text-muted-foreground">{e.sub}</p> : null}
        <Table className="tabular-nums">
          <TableHeader>
            <Row>
              {e.columns.map((col, i) => (
                <Head key={i} className={cn("whitespace-normal first:pl-3.5 last:pr-3.5", col.text && "text-left")}>
                  {col.label}
                </Head>
              ))}
            </Row>
          </TableHeader>
          <TableBody>
            {e.rows.map((r, i) => (
              <Row key={i} className={cn(r.hit && "bg-line-now/8 hover:bg-line-now/8")}>
                {r.cells.map((cell, j) => (
                  <Cell key={j} className={cn("first:pl-3.5 last:pr-3.5 pc:py-2.5", (e.columns[j]?.text || !cell.strong) && "whitespace-normal", e.columns[j]?.text && "text-left")}>
                    {cell.strong ? <Figure>{cell.text}</Figure> : cell.text}
                    {cell.note ? <Second className={cn(cell.strong && "whitespace-normal")}>{cell.note}</Second> : null}
                    {cell.change ? <ChangeText change={cell.change} className={cn(cell.text && "block text-sm")} /> : null}
                  </Cell>
                ))}
              </Row>
            ))}
          </TableBody>
        </Table>
        <p className="border-t px-3.5 py-2.5 text-sm text-muted-foreground">출처: {e.source}</p>
      </section>
      {e.go ? (
        <Link href={`/#${e.go.section}`} className={cn(buttonVariants({ variant: "outline" }), "mx-4 mt-3 h-auto min-h-11 justify-self-start font-semibold whitespace-normal pc:mx-5.5")}>
          {e.go.label}
          <ForwardMark />
        </Link>
      ) : null}
    </>
  );
}

/** Who put the answer together; nothing when there is no table to vouch for. */
const BY: Record<Answer["by"], string> = {
  ai: "AI가 정리한 답입니다. 표의 값은 저장해 둔 자료 그대로입니다.",
  code: "저장해 둔 자료로 계산한 답입니다.",
  declined: "표의 값은 저장해 둔 자료 그대로입니다.",
  none: "표의 값은 저장해 둔 자료 그대로입니다.",
};

export type Shown = { q: string; stage: Stage; evidence: Evidence | null; answer: Answer | null; feedback: Feedback | null; /** "12월 17일(목)", for an answer opened from the list. */ savedOn: string | null };

export function AnswerCard({
  shown,
  next,
  headingRef,
  onAsk,
  onAgain,
  onFeedback,
}: {
  shown: Shown;
  next: string[];
  headingRef: RefObject<HTMLHeadingElement | null>;
  onAsk: (q: string) => void;
  /** Asks the same question anew; absent when no more can be asked today. */
  onAgain?: () => void;
  onFeedback: (f: Feedback) => void;
}) {
  const { q, stage, answer: a } = shown;
  const busy = stage === "read" || stage === "find" || stage === "write";
  const evidence = a?.evidence ?? (stage === "write" ? shown.evidence : null);
  const by = a?.evidence ? BY[a.by] : null;
  return (
    <Card aria-labelledby="asked" aria-busy={busy} role="article" className="gap-0 py-0 text-base">
      <div className="bg-muted px-4 py-3 pc:px-5.5 pc:py-3.5">
        <h2 id="asked" ref={headingRef} tabIndex={-1} className="text-lg leading-snug font-semibold wrap-anywhere outline-none">
          <span className="block text-sm font-normal text-muted-foreground">물어보신 내용</span>
          {q}
        </h2>
      </div>
      {busy ? <Steps stage={stage} /> : null}
      {a || stage === "broken" ? (
        <div role="status" className="px-4 pt-4 pb-1 pc:px-5.5 pc:pt-5">
          <p className="text-[1.3125rem] leading-snug font-bold tracking-tight text-pretty">{a?.first ?? "지금은 답을 찾지 못했습니다."}</p>
          {(a?.rest ?? true) ? <p className="mt-2 text-pretty">{a?.rest ?? "답을 만드는 AI가 응답하지 않습니다. 잠시 뒤에 다시 물어봐 주세요. 아래 정해진 질문은 지금도 볼 수 있습니다."}</p> : null}
        </div>
      ) : null}
      {evidence ? <EvidenceTable evidence={evidence} /> : null}
      {stage === "write" ? <div className="h-4.5" /> : null}
      {stage === "broken" && onAgain ? (
        <Button variant="outline" className="mx-4 mt-3.5 justify-self-start bg-card font-semibold pc:mx-5.5" onClick={onAgain}>
          다시 물어보기
        </Button>
      ) : null}
      {!busy && next.length ? (
        <div className="mt-4.5 border-t">
          <h3 className="px-4 pt-3 pb-0.5 text-sm font-semibold text-muted-foreground pc:px-5.5">
            {stage === "broken" ? "지금 볼 수 있는 질문" : a?.by === "declined" ? "이런 것은 찾아 드릴 수 있습니다" : "이어서 물어보기"}
          </h3>
          <ul>
            {next.map((n) => (
              <li key={n} className="not-first:border-t">
                <button type="button" onClick={() => onAsk(n)} className={cn(QUESTION_ROW, "pc:px-5.5")}>
                  {n}
                  <QuestionMark />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {a ? (
        <div className="border-t px-4 pt-3.5 pb-4 pc:px-5.5">
          {shown.savedOn ? (
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <p className="font-semibold">{shown.savedOn}에 받은 답입니다.</p>
              {onAgain ? (
                <Button variant="outline" className="bg-card font-semibold" onClick={onAgain}>
                  지금 자료로 다시 물어보기
                </Button>
              ) : null}
            </div>
          ) : null}
          {by ? <p className="mb-2.5 text-sm text-muted-foreground">{by}</p> : null}
          {shown.feedback ? (
            <p role="status" className="font-semibold">
              알려 주셔서 고맙습니다.{shown.feedback === "bad" ? " 답을 고치는 데 쓰겠습니다." : ""}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2 max-pc:*:flex-auto">
              <Button variant="outline" className="bg-card font-semibold" onClick={() => onFeedback("good")}>
                도움이 됐어요
              </Button>
              <Button variant="outline" className="bg-card font-semibold" onClick={() => onFeedback("bad")}>
                답이 이상해요
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </Card>
  );
}
