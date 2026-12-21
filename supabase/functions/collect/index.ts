// Collector tick, called by pg_cron every two minutes with the secret key.
// See supabase/functions/_shared/collector.ts for the schedule and limits.

import { encodeBase64 } from "@std/encoding/base64";
import { withSupabase } from "@supabase/server";

import { type LaneName, runTick } from "../_shared/collector.ts";
import { recoverAt } from "../_shared/at_public.ts";
import { recoverKamis } from "../_shared/kamis_recovery.ts";
import { collectNews } from "../_shared/news_tick.ts";
import { geminiAi } from "../_shared/gemini.ts";
import { supabaseStore } from "../_shared/store_supabase.ts";

const USER_AGENT = "Mozilla/5.0 (compatible; garlic-monitor/1.0; company-internal price board)";

const http = {
  async get(url: string, timeoutMs = 20_000) {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
    return { status: res.status, text: await res.text() };
  },
  async getImage(url: string) {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(20_000) });
    return { status: res.status, type: res.headers.get("content-type")?.split(";")[0] ?? "image/png", base64: encodeBase64(await res.arrayBuffer()) };
  },
};

function secret(name: string): string | null {
  const v = Deno.env.get(name)?.trim();
  if (!v) return null;
  // An "Encoding" key pasted by mistake is decoded once; the collector encodes it itself.
  return v.includes("%") ? decodeURIComponent(v) : v;
}

const collect = {
  fetch: withSupabase({ auth: "secret" }, async (req, ctx) => {
    const dataGoKr = secret("DATA_GO_KR_SERVICE_KEY");
    const ecos = secret("ECOS_API_KEY");
    if (!dataGoKr || !ecos) {
      return Response.json({ error: "DATA_GO_KR_SERVICE_KEY and ECOS_API_KEY must be set as function secrets" }, { status: 500 });
    }
    // Without a Gemini key everything else still runs; see `ai` in CollectorDeps.
    const gemini = Deno.env.get("GEMINI_API_KEY")?.trim();
    const body = (await req.json().catch(() => ({}))) as { budgetMs?: number; lanes?: LaneName[] };
    const news = !body.lanes ? collectNews(ctx.supabaseAdmin, USER_AGENT).catch(() => console.warn("소식 수집 설정 확인 필요")) : undefined;
    const atPublic = !body.lanes && !body.budgetMs
      ? recoverAt(ctx.supabaseAdmin, USER_AGENT).catch(() => ({ error: "aT 공개 거래현황 확인 필요" }))
      : undefined;
    const recovery = !body.lanes && !body.budgetMs
      ? recoverKamis(ctx.supabaseAdmin, USER_AGENT).catch(() => ({ error: "KAMIS 공개 가격 확인 필요" }))
      : undefined;
    const report = await runTick({
      store: supabaseStore(ctx.supabaseAdmin),
      http,
      keys: { dataGoKr, ecos },
      ai: gemini ? geminiAi(gemini) : null,
      models: Deno.env.get("GEMINI_MODELS")?.split(",").map((m) => m.trim()).filter(Boolean),
      now: () => Date.now(),
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      budgetMs: Math.min(Math.max(body.budgetMs ?? 90_000, 5_000), 100_000),
      lanes: body.lanes,
    });
    await news;
    return Response.json({ ...report, atPublic: await atPublic, kamisPublic: await recovery });
  }),
};

export default collect;
