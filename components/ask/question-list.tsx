import { ForwardMark } from "@/components/dashboard/marks";
import { Card } from "@/components/ui/card";
import { FREE_ASK } from "@/lib/ask/config";
import { cn } from "@/lib/utils";

import { AskLink } from "./ask-link";

/** One question to a line, the whole line to press. */
export const QUESTION_ROW =
  "flex min-h-13 w-full items-center justify-between gap-3 px-4 py-2.5 text-left leading-snug font-medium outline-none hover:bg-foreground/4 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset";

export function QuestionMark() {
  return <ForwardMark className="text-muted-foreground" />;
}

/** 궁금한 점: the three questions of the morning and the way to ask another. */
export function CuriousCard({ questions, className, free }: { questions: { key: string; q: string }[]; className?: string; free?: boolean }) {
  return (
    <Card className={cn("gap-0 py-0 text-base", className)}>
      <h2 className="px-4 pt-3.5 pb-1.5 font-bold">궁금한 점</h2>
      <ul>
        {questions.map((q) => (
          <li key={q.key} className="not-first:border-t">
            <AskLink question={q.key} className={QUESTION_ROW}>
              {q.q}
              <QuestionMark />
            </AskLink>
          </li>
        ))}
      </ul>
      <AskLink className="flex min-h-13 items-center justify-center gap-2 border-t px-4 font-semibold outline-none hover:bg-foreground/4 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset">
        {(free ?? FREE_ASK) ? "직접 물어보기" : "다른 질문 보기"}
        <ForwardMark />
      </AskLink>
    </Card>
  );
}
