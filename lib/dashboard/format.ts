// Korean number and date wording shared by the screens.

import { fmt } from "@/supabase/functions/_shared/compare.ts";

export { fmt };

/** A real calendar day written YYYY-MM-DD (2026-02-30 is not one, though Date.parse accepts it). */
export function isIsoDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

/** "12월 17일(목)": the weekday helps people place a day at a glance. */
export function md(date: string): string {
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일(${weekday(date)})`;
}

/** "2024년 1월 3일" */
export function ymd(date: string): string {
  return `${date.slice(0, 4)}년 ${md(date)}`;
}

/** "26년 12월 17일(목)", for a narrow table. */
export function ymdShort(date: string): string {
  return ymd(date).slice(2);
}

/** "2026년 11월" */
export function ymLabel(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
}

/** 은 after a final consonant, 는 after a vowel. */
export function topicParticle(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? "은" : "는";
}

/** 이 after a final consonant, 가 after a vowel. */
export const subjectParticle = (word: string) => (topicParticle(word) === "은" ? "이" : "가");

/** "31.5톤", or "213kg" under a tonne. */
export function weight(kg: number): string {
  return kg >= 1000 ? `${fmt(kg / 1000, 1)}톤` : `${fmt(kg)}kg`;
}

/** A customs weight in 톤, with fewer decimals the heavier it is; under 100 kg it reads in kg. */
export function importWeight(kg: number): string {
  if (kg < 100) return `${fmt(kg)}kg`;
  return `${fmt(kg / 1000, kg >= 1_000_000 ? 0 : kg >= 1000 ? 1 : 2)}톤`;
}

const WEEKDAYS = "일월화수목금토";

export function weekday(date: string): string {
  return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/** The page title and the line under it: today's morning and the reference date, or the past day being viewed. */
export function greeting(today: string, date: string, latest: string): { title: string; subtitle: string } {
  return {
    title: `${md(today)} 아침`,
    subtitle: date === latest ? `${md(date)}까지의 자료입니다` : `${ymd(date)} 자료를 보고 있습니다`,
  };
}
