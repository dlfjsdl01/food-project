// Wording shared by the answers code writes.

import { fmt } from "@/lib/dashboard/format";
import { type Change, moved } from "@/lib/dashboard/model";

const PCT = /[\d.,]+%/;

/** "2.6%" out of a change; its direction is said in words. */
export const pctOf = (c: Change) => c.text.match(PCT)?.[0] ?? "0.0%";

/** "그때보다 10.0% 높습니다" */
export function against(now: number, then: number, than = "그때보다", same = "그때와 같습니다"): string {
  const c = moved(now, then);
  return !c || c.dir === "flat" ? same : `${than} ${pctOf(c)} ${c.dir === "up" ? "높습니다" : "낮습니다"}`;
}

export const won = (n: number) => `${fmt(n)}원`;

export const monthOnly = (ym: string) => `${Number(ym.slice(5, 7))}월`;

/** Sentences of a text; "1.5" and "2026.12" are not ends. */
export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}
