import { createClient } from "@supabase/supabase-js";
import { AiError, cloudflare } from "@/lib/ask/ai";
import { supabaseEnv } from "@/lib/supabase/env";
import { FREE_MODEL } from "@/lib/summary/model";
import { type Article, bodyAllowed, newsSummaryPrompt, readArticle, titleFrom, validateNewsSummary } from "@/lib/supply-news/summary";

export const maxDuration = 60;
const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json") ||
      Number(request.headers.get("content-length") ?? 0) > 160) return empty(400);
  const ticket = (await request.json().catch(() => null))?.ticket;
  if (typeof ticket !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ticket)) return empty(400);
  const { url, key } = supabaseEnv();
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const claimed = await db.rpc("take_news_translation", { p_ticket: ticket });
  if (claimed.error) return empty(503);
  if (!claimed.data) return empty(403);
  const article = claimed.data as Article & { receipt: string };
  async function finish(state: string, result: unknown = null) {
    const saved = await db.rpc("finish_news_translation", {
      p_receipt: article.receipt, p_state: state, p_result: result,
    });
    return empty(saved.error ? 503 : saved.data ? 204 : 409);
  }
  const ask = cloudflare(FREE_MODEL);
  if (!ask || process.env.GARLIC_NEWS_AI === "0") return finish("exhausted");
  try {
    const body = await readArticle(article).catch(() => "");
    const koreanTitle = /[가-힣]/.test(article.title);
    if (koreanTitle && !body) return finish(bodyAllowed(article) ? "retry" : "title_only");
    const answer = await ask(newsSummaryPrompt(article.title, body), {
      maxTokens: body ? 900 : 160, signal: AbortSignal.timeout(32000),
    });
    const value = JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/gi, ""));
    const checked = body ? validateNewsSummary(value, article.title + " " + body) : null;
    if (checked) {
      const result = koreanTitle ? { ...checked, translatedTitle: null } : checked;
      return finish("ready", result);
    }
    const translatedTitle = titleFrom(value, article.title);
    const retry = !translatedTitle || (bodyAllowed(article) && article.attempt < 3);
    return finish(retry ? "retry" : "title_only", translatedTitle ? { translatedTitle } : null);
  } catch (error) {
    return finish(error instanceof AiError && error.reason === "exhausted" ? "exhausted" : "retry");
  }
}
