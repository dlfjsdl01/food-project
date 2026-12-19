// Why no more free questions can be asked today, in words.

import { kstParts } from "@/supabase/functions/_shared/kst.ts";

/** What ask_limit() in the database says: one's own 30, the company's 100, or the AI's free daily use. */
export type Limit = "person" | "company" | "ai";
export const isLimit = (v: unknown): v is Limit => v === "person" || v === "company" || v === "ai";

/** The AI's free daily use starts again at 00:00 UTC. */
const AI_REFILL_HOUR_KST = 9;

export function limitNotice(limit: Limit, now: Date): { title: string; text: string } {
  const when = limit === "ai" ? `${kstParts(now).hour < AI_REFILL_HOUR_KST ? "오늘" : "내일"} 오전 ${AI_REFILL_HOUR_KST}시부터` : "내일";
  return {
    title: limit === "person" ? "오늘은 30번을 모두 물어보셨습니다" : "오늘 회사에서 물어볼 수 있는 횟수를 모두 썼습니다",
    text: `${when} 다시 물어보실 수 있습니다. 정해진 질문은 지금도 볼 수 있습니다.`,
  };
}
