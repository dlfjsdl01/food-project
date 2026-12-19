"use client";

import { useId, useState } from "react";

import { AskLink } from "@/components/ask/ask-link";
import { Card } from "@/components/ui/card";
import type { InsightView } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { FoldButton, ForwardMark } from "./marks";

/**
 * What changed and what it means. A phone shows the conclusion and opens the
 * rest on request; a PC has room for all of it. Absent when no text was made for the day.
 */
export function InsightCard({ insight }: { insight: InsightView | null }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!insight) return null;
  return (
    <section aria-labelledby={`${id}-title`}>
      <Card className="gap-0 bg-[color-mix(in_oklab,var(--line-now)_6%,var(--card))] pt-3.5 pb-0 text-base ring-line-now/20 pc:px-1 pc:pt-4.5 pc:pb-4">
        <h2 id={`${id}-title`} className="px-4 text-sm font-semibold text-line-now">
          시세 풀이
        </h2>
        <p className="mt-0.5 px-4 text-lg font-bold tracking-tight text-pretty pc:text-xl">{insight.headline}</p>
        <div id={`${id}-more`} className={cn("gap-3.5 px-4 pt-3 pb-1 pc:grid", open ? "grid" : "hidden")}>
          {insight.points.map((p) => (
            <div key={p.change}>
              {p.meaning ? (
                <dl className="grid gap-1.5">
                  <div>
                    <dt className="text-sm font-semibold text-muted-foreground">무엇이 바뀌었나</dt>
                    <dd>{p.change}</dd>
                  </div>
                  <div>
                    <dt className="text-sm font-semibold text-muted-foreground">무슨 뜻인가</dt>
                    <dd>{p.meaning}</dd>
                  </div>
                </dl>
              ) : (
                <p>{p.change}</p>
              )}
            </div>
          ))}
          <p className="text-sm text-muted-foreground">
            {insight.byAi ? "AI가 정리한 글입니다 · " : null}
            {insight.asOf}
          </p>
        </div>
        <div className="mt-2.5 flex border-t border-line-now/20 pc:hidden">
          <FoldButton open={open} onToggle={() => setOpen(!open)} controls={`${id}-more`} className="h-12 w-auto flex-1">
            {open ? "접기" : "자세히 읽기"}
          </FoldButton>
          <AskLink className="flex h-12 flex-1 items-center justify-center gap-1.5 border-l border-line-now/20 font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset">
            물어보기
            <ForwardMark />
          </AskLink>
        </div>
      </Card>
    </section>
  );
}
