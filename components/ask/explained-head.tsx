"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chevron, ForwardMark } from "@/components/dashboard/marks";
import { FREE_ASK } from "@/lib/ask/config";
import type { ExplainedSection, Explanation } from "@/lib/ask/explain";

import { AskLink } from "./ask-link";

// Which explanations are open, kept while moving between screens so that
// coming back from the question screen finds the page as it was left.
const opened = new Set<ExplainedSection>();

/**
 * A section's title with its explanation. On a phone the explanation opens
 * right under the button, before the section's own controls; on a PC it opens
 * under the whole header.
 */
export function ExplainedHead({ section, title, description, explanation, children }: { section: ExplainedSection; title: string; description?: React.ReactNode; explanation: Explanation[]; children?: React.ReactNode }) {
  const [open, setOpen] = useState(() => opened.has(section));
  const id = `explain-${section}`;
  const toggle = () => {
    if (open) opened.delete(section);
    else opened.add(section);
    setOpen(!open);
  };
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5">
      <div>
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        <Button variant="ghost" aria-expanded={open} aria-controls={id} onClick={toggle} className="-mb-1.5 gap-2 px-0 font-semibold text-line-now hover:bg-transparent hover:text-line-now aria-expanded:bg-transparent aria-expanded:text-line-now dark:hover:bg-transparent">
          설명 보기
          <Chevron />
        </Button>
      </div>
      <Card id={id} hidden={!open} role="region" aria-label={`${title} 설명`} className="basis-full gap-0 bg-muted py-0 text-base ring-0 pc:order-3">
        <dl className="grid gap-3.5 p-4 pc:grid-cols-2 pc:gap-x-8 pc:gap-y-4 pc:px-5 pc:py-4.5">
          {explanation.map((e) => (
            <div key={e.term}>
              <dt className="font-bold">{e.term}</dt>
              <dd>
                {e.text}
                {e.example ? <span className="mt-1.5 block rounded-lg bg-card px-3 py-2 tabular-nums">{e.example}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
        <AskLink className="flex min-h-13 items-center justify-center gap-2 border-t border-t-foreground/10 px-4 font-semibold outline-none hover:bg-foreground/5 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset">
          {FREE_ASK ? "여기에 없는 내용 물어보기" : "다른 질문 보기"}
          <ForwardMark />
        </AskLink>
      </Card>
      {children ? <div className="max-pc:contents pc:order-2">{children}</div> : null}
    </div>
  );
}
