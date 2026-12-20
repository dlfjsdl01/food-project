import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SectionHead } from "@/components/dashboard/marks";
import { type SupplyEntry, SupplyForm } from "@/components/supply/supply-form";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { fmt, ymLabel } from "@/lib/dashboard/format";
import { createClient } from "@/lib/supabase/server";
import { isWebUrl } from "@/lib/supply/parse";
import { kstParts } from "@/supabase/functions/_shared/kst.ts";

export const metadata: Metadata = { title: "중국 수급표 · 마늘 모니터링 시스템" };

const MINISTRY_LIST = "https://scs.moa.gov.cn/jcyj/";

export default async function SupplyPage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");

  const { data, error } = await supabase.from("china_supply_reports").select("*").order("published_on", { ascending: false }).order("meeting", { ascending: false });
  if (error) throw new Error(error.message);
  const reports = (data ?? []) as SupplyEntry[];

  return (
    <main className="mx-auto w-full max-w-[1120px] px-3 py-4 text-base sm:px-6">
      <Link href="/" className="mb-2 inline-flex min-h-11 items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        ‹ 아침 화면으로
      </Link>
      <SectionHead title="중국 마늘 수급표" description="농업농촌부가 새로 발표하면 자동으로 읽어 옵니다. 값을 고치거나, 읽지 못한 발표를 직접 넣을 때 이 화면을 씁니다.">
        <a href={MINISTRY_LIST} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-auto min-h-11 max-w-full whitespace-normal")}>
          농업농촌부 발표 목록 열기 ↗
        </a>
      </SectionHead>
      <div className="grid grid-cols-1 items-start gap-4 min-[60rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <SupplyForm reports={reports} thisMonth={kstParts(new Date()).date.slice(0, 7)} />
        <Card className="gap-0 py-0">
          <div className="border-b px-4 py-3">
            <h3 className="text-base font-semibold">발표 목록</h3>
          </div>
          {reports.length ? (
            <ul>
              {reports.map((r) => (
                <li key={r.meeting} className="flex justify-between gap-2 border-b px-4 py-3 text-base last:border-b-0">
                  <span>
                    {ymLabel(r.meeting)} 회의
                    <br />
                    <span className="text-muted-foreground">
                      발표 {r.published_on}
                      {r.production != null ? ` · 생산량 ${fmt(Number(r.production))}만 톤` : ""}
                      <br />
                      {r.source === "auto" ? "자동으로 읽음" : "직접 입력"}
                    </span>
                  </span>
                  {isWebUrl(r.source_url) ? (
                    <a href={r.source_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 shrink-0 items-center text-sm text-muted-foreground underline-offset-4 hover:underline">
                      원문
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-base text-muted-foreground">아직 발표 자료가 없습니다.</p>
          )}
        </Card>
      </div>
    </main>
  );
}
