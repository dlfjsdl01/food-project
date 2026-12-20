"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canonicalUrl, categories, countries, dateOk, labels, stages, todayKst } from "@/lib/supply-news/model";
import { validateNewsSummary } from "@/lib/supply-news/summary";
import { createClient } from "@/lib/supabase/server";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export type NewsResult =
  | { code: "saved" | "invalid" | "failed" | "duplicate" | "translation" | "signedOut" }
  | { code: "note"; id: string };

export async function reviewNews(form: FormData): Promise<NewsResult> {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims || data.claims.app_metadata?.role !== "admin") return { code: "signedOut" };
  const retry = text(form, "retry_note");
  if (retry) {
    const note = text(form, "note");
    if (!uuid.test(retry) || note.length > 800) return { code: "invalid" };
    const { error } = await db.from("news_notes").upsert({ news_id: retry, note }, { onConflict: "news_id" });
    if (error) return { code: "note", id: retry };
    revalidatePath("/");
    revalidatePath("/news");
    return { code: "saved" };
  }
  const id = text(form, "id");
  if (id && !uuid.test(id)) return { code: "invalid" };
  const status = text(form, "status");
  const note = text(form, "note");
  const event_name = text(form, "event_name") || null;
  const category = text(form, "category");
  const stage = text(form, "stage");
  if (
    !Object.hasOwn(labels, status) || note.length > 800 || (event_name?.length ?? 0) > 100 ||
    !categories.some((c) => c === category) || !stages.some((c) => c === stage)
  ) return { code: "invalid" };
  const translatedTitle = text(form, "translated_title");
  const summaryLines = text(form, "summary_lines").split("\n").map((v) => v.trim()).filter(Boolean);
  const numericFacts = text(form, "numeric_facts").split("\n").map((v) => v.trim()).filter(Boolean);
  const marketImpact = text(form, "market_impact");
  const summaryFields: Record<string, unknown> = {};
  if (id && text(form, "edit_translation") === "1") {
    const checked = validateNewsSummary({
      translatedTitle, lines: summaryLines, numbers: numericFacts, marketImpact, excerpt: text(form, "excerpt"),
    });
    if (!translatedTitle || translatedTitle.length > 300 || !/[가-힣]/.test(translatedTitle) ||
        (!checked && (summaryLines.length || numericFacts.length || marketImpact || text(form, "excerpt")))) {
      return { code: "translation" };
    }
    Object.assign(summaryFields, { translated_title: translatedTitle, summary_status: checked ? "edited" : "title_only" });
    if (checked) Object.assign(summaryFields, {
      summary_lines: checked.lines, numeric_facts: checked.numbers,
      translated_excerpt: checked.excerpt || null, market_impact: checked.marketImpact,
    });
  }
  const values = { category, status, event_name, stage, ...summaryFields };
  let news_id = id;
  if (id) {
    let query = db.from("supply_news").update(values).eq("id", id);
    // A title alone is allowed only if there is still no summary at write time.
    if (summaryFields.summary_status === "title_only") query = query.is("summary_lines", null);
    const saved = await query.select("id").maybeSingle();
    if (!saved.error && !saved.data) return { code: summaryFields.summary_status === "title_only" ? "translation" : "failed" };
    if (saved.error) return { code: "failed" };
  } else {
    const published_at = text(form, "published_at");
    const title = text(form, "title"), country = text(form, "country");
    const canonical_url = canonicalUrl(text(form, "url"));
    if (
      !title || title.length > 300 || !canonical_url || canonical_url.length > 2048 || !countries.some((c) => c === country) ||
      !dateOk(published_at) || published_at > todayKst()
    ) return { code: "invalid" };
    const source = new URL(canonical_url).hostname.replace(/^www\./, "");
    const saved = await db.from("supply_news").insert({ ...values, source, country, published_at, title, canonical_url }).select("id")
      .single();
    if (saved.error || !saved.data) return { code: saved.error?.code === "23505" ? "duplicate" : "failed" };
    news_id = saved.data.id;
  }
  if (note || id) {
    const saved = await db.from("news_notes").upsert({ news_id, note }, { onConflict: "news_id" });
    if (saved.error) return { code: "note", id: news_id };
  }
  revalidatePath("/");
  revalidatePath("/news");
  return { code: "saved" };
}

export async function toggleNewsFavorite(form: FormData) {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  const user_id = data?.claims?.sub;
  const news_id = text(form, "news_id");
  if (!user_id || !uuid.test(news_id)) redirect("/login");
  const query = db.from("supply_news_favorites");
  const result = text(form, "remove") === "1"
    ? await query.delete().eq("news_id", news_id).eq("user_id", user_id)
    : await query.insert({ user_id, news_id });
  if (result.error && result.error.code !== "23505") redirect("/news?result=favorite");
  revalidatePath("/news");
}
