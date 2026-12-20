"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canonicalUrl, categories, countries, dateOk, labels, stages, todayKst } from "@/lib/supply-news/model";
import { validateNewsSummary } from "@/lib/supply-news/summary";
import { createClient } from "@/lib/supabase/server";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function back(code: string): never {
  redirect("/news?manage=1&result=" + code);
}

export async function reviewNews(form: FormData) {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims || data.claims.app_metadata?.role !== "admin") redirect("/");
  const id = text(form, "id");
  const status = text(form, "status");
  const note = text(form, "note");
  const event_name = text(form, "event_name") || null;
  const category = text(form, "category");
  const stage = text(form, "stage");
  if (
    !Object.hasOwn(labels, status) || note.length > 800 || (event_name?.length ?? 0) > 100 ||
    !categories.some((c) => c === category) || !stages.some((c) => c === stage)
  ) back("invalid");
  const translatedTitle = text(form, "translated_title");
  const summaryLines = text(form, "summary_lines").split("\n").map((v) => v.trim()).filter(Boolean);
  const numericFacts = text(form, "numeric_facts").split("\n").map((v) => v.trim()).filter(Boolean);
  const marketImpact = text(form, "market_impact");
  const summaryFields: Record<string, unknown> = {};
  if (id && text(form, "edit_translation") === "1") {
    const checked = validateNewsSummary({
      translatedTitle, lines: summaryLines, numbers: numericFacts, marketImpact, excerpt: text(form, "excerpt"),
    });
    if (!checked && (summaryLines.length || numericFacts.length || marketImpact || text(form, "excerpt") ||
      translatedTitle.length > 300)) back("invalid");
    Object.assign(summaryFields, {
      translated_title: translatedTitle || null, summary_lines: checked?.lines ?? null,
      numeric_facts: checked?.numbers ?? null, translated_excerpt: checked?.excerpt || null,
      market_impact: checked?.marketImpact ?? null, summary_status: checked ? "edited" : "title_only",
    });
  }
  const values = { category, status, event_name, stage, ...summaryFields };
  let news_id = id;
  if (id) {
    if (!uuid.test(id)) back("invalid");
    const saved = await db.from("supply_news").update(values).eq("id", id).select("id").single();
    if (saved.error) back("failed");
  } else {
    const published_at = text(form, "published_at");
    const title = text(form, "title"), country = text(form, "country");
    const canonical_url = canonicalUrl(text(form, "url"));
    if (
      !title || title.length > 300 || !canonical_url || canonical_url.length > 2048 || !countries.some((c) => c === country) ||
      !dateOk(published_at) || published_at > todayKst()
    ) back("invalid");
    const source = new URL(canonical_url).hostname.replace(/^www\./, "");
    const saved = await db.from("supply_news").insert({ ...values, source, country, published_at, title, canonical_url }).select("id")
      .single();
    if (saved.error || !saved.data) back(saved.error?.code === "23505" ? "duplicate" : "failed");
    news_id = saved.data.id;
  }
  if (note || id) {
    const saved = await db.from("news_notes").upsert({ news_id, note }, { onConflict: "news_id" });
    if (saved.error) back("note");
  }
  revalidatePath("/");
  revalidatePath("/news");
  back("saved");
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
