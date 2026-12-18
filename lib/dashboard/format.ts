// Korean number and date wording shared by the screens.

export function fmt(n: number, digits = 0): string {
  return n.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** A real calendar day written YYYY-MM-DD (2026-02-30 is not one, though Date.parse accepts it). */
export function isIsoDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

/** "12월 17일" without the weekday, for running text that names the weekday itself. */
export function mdPlain(date: string): string {
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
}

/** "12월 17일(목)": the weekday helps people place a day at a glance. */
export function md(date: string): string {
  return `${mdPlain(date)}(${weekday(date)})`;
}

/** "2024년 1월 3일" */
export function ymd(date: string): string {
  return `${date.slice(0, 4)}년 ${md(date)}`;
}

/** "2026년 11월" */
export function ymLabel(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
}

/** 과 after a final consonant, 와 after a vowel (펑현과, 화이양과, 진샹 종합과). */
function andParticle(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return "와";
  return (c - 0xac00) % 28 ? "과" : "와";
}

/** "A", "A과 B", "A, B와 C"; each item's particle is chosen from `spoken`, its Korean reading. */
export function joinAnd(items: { text: string; spoken: string }[]): string {
  if (items.length <= 1) return items[0]?.text ?? "";
  const head = items.slice(0, -1);
  const last = head.at(-1)!;
  return `${head.slice(0, -1).map((i) => `${i.text}, `).join("")}${last.text}${andParticle(last.spoken)} ${items.at(-1)!.text}`;
}

const WEEKDAYS = "일월화수목금토";

export function weekday(date: string): string {
  return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/** The line under the title: today's morning and the reference date, or the past day being viewed. */
export function greeting(today: string, date: string, latest: string): string {
  if (date === latest) return `${ymd(today)} 아침 · ${md(date)}까지의 자료`;
  return `${ymd(date)} 자료를 보고 있습니다`;
}
