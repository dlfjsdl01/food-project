import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AskScreen, type Asked } from "@/components/ask/ask-screen";
import { openDesk } from "@/lib/ask/answer";
import { askModel, HISTORY_SHOWN } from "@/lib/ask/config";
import { isLimit } from "@/lib/ask/limit";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "질문하기 · 마늘 모니터링 시스템" };

export default async function AskPage({ searchParams }: PageProps<"/ask">) {
  const { q } = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  const isAdmin = (auth.claims as { app_metadata?: { role?: string } }).app_metadata?.role === "admin";
  const model = askModel(isAdmin);

  const [{ fixed }, limit, asked] = await Promise.all([
    openDesk(supabase),
    model ? supabase.rpc("ask_limit") : null,
    supabase.from("ask_questions").select("id,question,asked_at,answer,feedback").not("answer", "is", null).order("asked_at", { ascending: false }).limit(HISTORY_SHOWN),
  ]);
  if (limit?.error) console.error("ask_limit:", limit.error.code);
  if (asked.error) console.error("ask history:", asked.error.code);
  const free = !!model && !!process.env.CLOUDFLARE_ACCOUNT_ID && !!process.env.CLOUDFLARE_AI_TOKEN;

  return (
    <main className="mx-auto w-full max-w-[1168px] px-4 pb-8 text-base sm:px-6">
      <AskScreen key={String(q ?? "")} fixed={fixed} open={typeof q === "string" ? q : null} history={(asked.data ?? []) as Asked[]} limit={isLimit(limit?.data) ? limit.data : null} free={free} />
    </main>
  );
}
