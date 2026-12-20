import type { Group } from "@/lib/supply-news/model";
import { categories, countries, stages } from "@/supabase/functions/_shared/news.ts";

export type Digest = { title: string; lines: string[]; ai: boolean };
export const FREE_MODEL = "@cf/google/gemma-4-26b-a4b-it";

// Only closed-vocabulary facts are ever sent. No headlines, URLs, private notes,
// publisher content or user-supplied strings are part of the model input.
export function factsFor(groups: Group[]) {
  const counts = new Map<string, number>();
  for (const { lead: g } of groups) {
    if (
      !g.feed || ![...countries].some((x) => x === g.country) || !categories.some((x) => x === g.category) ||
      !stages.some((x) => x === g.stage)
    ) continue;
    const key = [g.country, g.category, g.stage].join(" · ");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].slice(0, 18).map(([label, n]) => label + " " + n + "건");
}
const hints = [
  "도입 계획과 실제 통관량을 나눠 확인하세요.",
  "입찰 물량과 낙찰 물량은 같은 물량일 수 있습니다.",
  "작황은 피해 조사 결과와 이후 출하량을 함께 확인하세요.",
  "재고 전망은 조사 기준일과 발표일을 구분해 보세요.",
  "시세는 원산지와 규격, 통화가 같은 값끼리 비교하세요.",
];
export function prompt(facts: string[], days: 1 | 7) {
  return "마늘 수입 담당자를 위한 최근 " + days +
    "일 수급 브리핑입니다. 중요한 서로 다른 항목을 최대 2개 고르고 중요도 순으로 0부터 시작하는 번호의 JSON 배열만 출력하세요. 취소·정정·정책·입찰을 우선하세요. 예시 [1,0]. " +
    JSON.stringify(facts);
}
export function validatePicks(value: unknown, n: number): number[] | null {
  if (!Array.isArray(value) || value.length !== Math.min(n, 2) || !value.length || new Set(value).size !== value.length) return null;
  return value.every((i) => Number.isInteger(i) && i >= 0 && i < n) ? value : null;
}
export function digest(groups: Group[], picks: number[] | null): Digest {
  if (!groups.length) return { title: "이 기간에 등록된 소식이 없습니다.", lines: [], ai: false };
  const links = groups.reduce((n, g) => n + g.links.length, 0);
  const facts = factsFor(groups);
  const selected = validatePicks(picks, facts.length);
  const order = selected?.map((i) => facts[i]) ?? [];
  const chosen = order.map((f) =>
    groups.find((g) => g.lead.feed && f.startsWith([g.lead.country, g.lead.category, g.lead.stage].join(" · ") + " "))
  );
  const primary = [...new Set([...chosen.filter((g): g is Group => !!g), ...groups])].slice(0, 2);
  const lines = primary.map((g) => {
    const lead = g.lead;
    const count = g.links.length > 1 ? " · 보도 " + g.links.length + "건" : "";
    return lead.country + " " + lead.stage + " · " + g.name + count;
  });
  const topics = primary.map((g) => g.lead.category + " " + g.lead.stage).join(" ");
  const hint = /입찰|낙찰/.test(topics)
    ? hints[1]
    : /수입|계획/.test(topics)
    ? hints[0]
    : /날씨|수확/.test(topics)
    ? hints[2]
    : /재고|전망/.test(topics)
    ? hints[3]
    : /가격/.test(topics)
    ? hints[4]
    : null;
  const title = "소식 " + groups.length + "건 · 원문 " + links + "개";
  return { title, lines: [...lines, ...(hint ? [hint] : [])], ai: !!selected };
}
