import { addDays, kstParts } from "@/supabase/functions/_shared/kst.ts";
import { canonicalUrl, categories, countries, dateOk, isBriefingCategory, stages } from "@/supabase/functions/_shared/news.ts";
export { canonicalUrl, categories, countries, dateOk, isBriefingCategory, stages };
export type NewsStatus = "new" | "reviewing" | "published" | "hidden";
export const labels = { new: "새 소식", reviewing: "검토 중", published: "공개", hidden: "숨김" };
export type Story = {
  id: string;
  title: string;
  canonical_url: string;
  source: string;
  published_at: string;
  feed: string | null;
  country: string;
  category: string;
  stage: string;
  status: NewsStatus;
  event_name: string | null;
  translated_excerpt?: string | null;
  translated_title?: string | null;
  summary_lines?: string[] | null;
  numeric_facts?: string[] | null;
  market_impact?: string | null;
  /** Derived only while reading. Never persisted as an AI or administrator edit. */
  reportYear?: number;
  summary_status?: "waiting" | "ready" | "title_only" | "retry" | "review" | "edited";
};
export type Group = { name: string; lead: Story; links: Story[] };
export type FeedState = {
  id: string;
  state: string;
  matched: number | null;
  last_success: string | null;
  reason: string | null;
  tried_at: string | null;
  attempts: number;
};
export const todayKst = () => kstParts(new Date()).date;
export const weekStart = (date: string) => addDays(date, -6);
export function groupStories(stories: Story[]): Group[] {
  const groups = new Map<string, Group>();
  const links = new Set<string>();
  for (const item of stories) {
    const url = canonicalUrl(item.canonical_url);
    if (!url || links.has(url)) continue;
    links.add(url);
    const name = item.event_name || item.translated_title || item.title;
    // A correction, award or cancellation is never folded into an earlier plan.
    const key = [item.country, item.stage, item.event_name ? "event" : item.published_at, (item.event_name || item.title).replace(/\s+/g, "").toLowerCase()].join(
      "|",
    );
    const group = groups.get(key);
    if (group) group.links.push(item);
    else groups.set(key, { name, lead: item, links: [item] });
  }
  return [...groups.values()];
}
export function periodGroups(rows: Story[], day: string, days: 1 | 7) {
  const from = days === 1 ? day : weekStart(day);
  return groupStories(rows.filter((r) => r.status === "published" && isBriefingCategory(r.category) && r.published_at >= from && r.published_at <= day));
}
export function feedDelay(feed: FeedState, now = Date.now()) {
  if (!feed.tried_at) return null;
  const age = now - Date.parse(feed.tried_at);
  if (age > 24 * 3600000) return "24시간 이상 수집 시도 없음";
  if (age > 15 * 3600000) return "정기 수집 지연";
  if (feed.state === "running" && age > 10 * 60000) return "수집 시작 후 10분 경과";
  if (feed.last_success && now - Date.parse(feed.last_success) > 24 * 3600000) return "마지막 성공 후 24시간 경과";
  return null;
}

export function dataStatus(feeds: FeedState[], count: number, now = new Date()) {
  if (!feeds.length || !feeds.some((f) => f.tried_at)) return "첫 수집 대기 중";
  const problem = feeds.filter((f) => f.state === "error" || feedDelay(f, now.getTime()));
  if (problem.length) return "수집처 " + problem.length + "곳 확인 필요 · 기존 소식 표시";
  if (feeds.some((f) => f.state !== "ok")) return "일부 수집처 확인 중";
  return count ? "수집처 " + feeds.length + "곳 확인" : "새 마늘 소식 없음";
}
