import type { SupabaseClient } from "@supabase/supabase-js";
import { feeds, parseNewsPage } from "./news.ts";
import { kstParts } from "./kst.ts";

// Reserve one feed per tick. At most three attempts per source and slot.
// Independent from price job locks, API quotas and backfill cursors.
export async function collectNews(db: SupabaseClient, agent: string) {
  const { data, error } = await db.rpc("claim_news_feed");
  if (error) throw new Error("소식 예약 오류");
  const feed = feeds.find((s) => s.key === data);
  if (!feed) return;
  let result = "수집처 연결 실패";
  try {
    const response = await fetch(feed.url, {
      redirect: "error",
      headers: { "User-Agent": agent },
      signal: AbortSignal.timeout(14000),
    });
    if (!response.ok || !response.body) {
      result = "응답 오류 " + response.status;
      throw new Error();
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0, text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4_000_000) {
        result = "응답 용량 초과";
        await reader.cancel();
        throw new Error();
      }
      text += decoder.decode(value, { stream: true });
    }
    result = "게시일·링크 형식 확인 필요";
    const rows = parseNewsPage(text + decoder.decode(), feed, kstParts(new Date()).date);
    result = "소식 저장 실패";
    if (rows.length) {
      const saved = await db.from("supply_news").upsert(rows, { onConflict: "canonical_url", ignoreDuplicates: true });
      if (saved.error) throw new Error();
    }
    const saved = await db.from("news_feeds").update({
      state: "ok",
      last_success: new Date().toISOString(),
      matched: rows.length,
      reason: null,
    }).eq("id", feed.key);
    if (saved.error) throw new Error();
  } catch {
    await db.from("news_feeds").update({ state: "error", reason: result }).eq("id", feed.key);
  }
}
