// Turns the period a model picked, a short code from a fixed grammar, into
// days. The model never works out a date on its own beyond reading a calendar.

import { isIsoDay, md, ymLabel, ymd } from "@/lib/dashboard/format";
import { addDays, addMonths, lastDayOfMonth, monthOf } from "@/supabase/functions/_shared/kst.ts";

export type When =
  | { kind: "latest" }
  /** The day this many days before the latest value. */
  | { kind: "ago"; days: number }
  | { kind: "day"; date: string }
  | { kind: "range"; from: string; to: string; label: string }
  /** The last days up to the latest value. */
  | { kind: "past"; days: number };

const isMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** Monday of a month's nth week; a week belongs to the month its Thursday is in. */
export function weekOfMonth(ym: string, n: number): string {
  const first = `${ym}-01`;
  const dow = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday is 0
  const monday = addDays(first, dow <= 3 ? -dow : 7 - dow);
  return addDays(monday, (n - 1) * 7);
}

const ORDINAL = ["첫째", "둘째", "셋째", "넷째", "다섯째"];

/** null when the code is not in the grammar. */
export function parseWhen(code: string, today: string): When | null {
  const s = code.trim();
  if (s === "latest") return { kind: "latest" };
  const rel = s.match(/^(ago|past):(\d{1,3})$/);
  if (rel) return Number(rel[2]) ? { kind: rel[1] as "ago" | "past", days: Number(rel[2]) } : { kind: "latest" };
  const before = s.match(/^before:([1-9]\d{0,2})$/);
  if (before) {
    const [from, to] = [addDays(today, 1 - 2 * Number(before[1])), addDays(today, -Number(before[1]))];
    return { kind: "range", from, to, label: `${ymd(from)}–${from.slice(0, 4) === to.slice(0, 4) ? md(to) : ymd(to)}` };
  }
  if (isIsoDay(s)) return { kind: "day", date: s };
  const week = s.match(/^(\d{4}-\d{2})-W([1-5])$/);
  if (week && isMonth(week[1])) {
    const from = weekOfMonth(week[1], Number(week[2]));
    const to = addDays(from, 6);
    return { kind: "range", from, to, label: `${ymLabel(week[1])} ${ORDINAL[Number(week[2]) - 1]} 주` };
  }
  if (isMonth(s)) return { kind: "range", from: `${s}-01`, to: lastDayOfMonth(s), label: ymLabel(s) };
  if (/^\d{4}$/.test(s)) return { kind: "range", from: `${s}-01-01`, to: `${s}-12-31`, label: `${s}년` };
  const [a, b, extra] = s.split("..");
  if (!b || extra) return null;
  const from = isMonth(a) ? `${a}-01` : isIsoDay(a) ? a : null;
  const to = isMonth(b) ? lastDayOfMonth(b) : isIsoDay(b) ? b : null;
  if (!from || !to || from > to) return null;
  if (from === to) return { kind: "day", date: from };
  return { kind: "range", from, to, label: isMonth(a) && isMonth(b) ? `${ymLabel(a)}–${ymLabel(b)}` : `${ymd(from)}–${a.slice(0, 4) === b.slice(0, 4) ? md(to) : ymd(to)}` };
}

/** Prefer a single explicit calendar month or day to a guessed offset. */
export function calendarPeriod(question: string, today: string): When | null {
  const q = question.replace(/\s+/g, "");
  if (/부터|까지|대비|비교|전년|전월|지난주|이번주|이맘때|최근|분기|개월|월(?:초|말|중순|초순|하순|마다|별|간|전|후|이후|이전|첫|둘|셋|넷|다섯|마지막|\d)|\d+일|주차/.test(q)) return null;
  const mentions = [...q.matchAll(/어제|그제|그저께|지난달|저번달|이번달|다음달|(?<!\d)(?:\d{4}년|재작년|작년|지난해|올해)?(?:1[0-2]|0?[1-9])월/g)];
  if (mentions.length !== 1) return null;
  const token = mentions[0][0];
  if (/작년|지난해|올해|\d{4}년|\d+월/.test(q.replace(token, ""))) return null;
  if (/어제|그제|그저께/.test(token)) return { kind: "day", date: addDays(today, token === "어제" ? -1 : -2) };
  if (token.endsWith("달")) return parseWhen(addMonths(monthOf(today), token === "이번달" ? 0 : token === "다음달" ? 1 : -1), today);
  const [, y, m] = token.match(/^(.*?)(\d{1,2})월$/)!;
  let year = Number(today.slice(0, 4));
  if (y === "재작년") year -= 2;
  else if (y === "작년" || y === "지난해" || (!y && Number(m) > Number(today.slice(5, 7)))) year--;
  else if (/^\d/.test(y)) year = Number(y.slice(0, 4));
  return parseWhen(year + "-" + m.padStart(2, "0"), today);
}

/** The months a period covers, for figures that come by the month. `shown` is the last confirmed one. */
export function monthsOf(when: When, shown: string): { from: string; to: string } {
  if (when.kind === "latest") return { from: shown, to: shown };
  if (when.kind === "ago") return ((m) => ({ from: m, to: m }))(addMonths(shown, -Math.max(1, Math.round(when.days / 30.4))));
  if (when.kind === "past") return { from: addMonths(shown, 1 - Math.max(1, Math.round(when.days / 30.4))), to: shown };
  if (when.kind === "day") return { from: monthOf(when.date), to: monthOf(when.date) };
  return { from: monthOf(when.from), to: monthOf(when.to) };
}
