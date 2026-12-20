export { newsSummaryPrompt, validateNewsSummary, titleFrom } from "@/supabase/functions/_shared/news_summary.ts";
export type { NewsSummary } from "@/supabase/functions/_shared/news_summary.ts";

export type Article = { title: string; feed: string | null; country: string; url: string | null; attempt: number };

// No redirects, query strings, user URLs, external assets or additional domains.
export function bodyAllowed(item: Article) {
  return item.feed === "vietnam" && item.country === "베트남" && !!item.url &&
    /^https:\/\/lyson\.quangngai\.gov\.vn\/danh-muc-cot-phai\/tin-tuc\/kinh-te\/[a-z0-9_-]+\.html$/i.test(item.url);
}

export function articleText(html: string) {
  const match = /<div\b[^>]*class=["']article-content font-size-text [^"']*["'][^>]*>/i.exec(html);
  if (!match) return "";
  const section = html.slice(match.index + match[0].length);
  const end = section.search(/<div\s+class=["'](?:clearfix mt-10|aritcle-source)|<\/article>/i);
  if (end < 0) return "";
  const text = section.slice(0, end)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|form|iframe|nav|aside|footer|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").normalize("NFC").trim();
  if (text.length < 130 || !/tỏi/iu.test(text)) return "";
  return Array.from(text).slice(0, 4600).join("");
}

export async function readArticle(item: Article) {
  if (!bodyAllowed(item) || !item.url) return "";
  const response = await fetch(item.url, {
    redirect: "error", signal: AbortSignal.timeout(12000), cache: "no-store",
    headers: { "User-Agent": "Mozilla/5.0 (compatible; garlic-monitor/1.0; company-internal price board)" },
  });
  if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("text/html")) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, html = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 1_500_000) { await reader.cancel(); return ""; }
    html += decoder.decode(value, { stream: true });
  }
  return articleText(html + decoder.decode());
}
