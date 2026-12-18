import { Calendar03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ChinaTable } from "@/components/dashboard/china-table";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { DomesticTabs } from "@/components/dashboard/domestic-tabs";
import { InsightCard } from "@/components/dashboard/insight-card";
import { ImportsTable } from "@/components/dashboard/imports-table";
import { FreshnessLine, KpiGrid, LateAlert, SectionHead, SupplyCard } from "@/components/dashboard/overview";
import { TrendCharts } from "@/components/dashboard/trend-charts";
import type { DashboardQuery } from "@/components/dashboard/use-dashboard-url";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ymd } from "@/lib/dashboard/format";
import { loadDashboard } from "@/lib/dashboard/load";
import { CMP, buildDashboard, pickCmp } from "@/lib/dashboard/model";
import { createClient } from "@/lib/supabase/server";
import { RECORD_START } from "@/supabase/functions/_shared/catalog.ts";

const first = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

export default async function MorningPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");

  const cmp = pickCmp(first(sp.cmp));
  const query: DashboardQuery = { date: first(sp.date), cmp: cmp === "d1" ? undefined : cmp, ym: first(sp.ym), country: first(sp.country) };
  const input = await loadDashboard(supabase, { date: query.date, cmp, ym: query.ym ?? null, country: query.country ?? null });
  const view = buildDashboard(input);
  const header = CMP[view.cmp].header;
  const backHref = query.cmp ? `/?cmp=${query.cmp}` : "/";

  return (
    <main className="mx-auto w-full max-w-[1120px] px-3 py-4 text-base sm:px-6">
      <DashboardHeader greeting={view.greeting} date={view.date} latest={view.latest} cmp={view.cmp} query={query} />
      {view.beforeRecord ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} />
            </EmptyMedia>
            <EmptyTitle>{ymd(view.date)}의 기록은 없습니다</EmptyTitle>
            <EmptyDescription>
              이 시스템은 {ymd(RECORD_START)}부터의 자료를 모아 두었습니다. 그 이후 날짜를 고르면 그날의 시세와 수입 통계를 볼 수 있습니다.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href={backHref} className={buttonVariants({ variant: "outline" })}>
              가장 최근 날짜로 돌아가기
            </Link>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <InsightCard insight={view.insight} />
          <LateAlert alerts={view.alerts} />
          <FreshnessLine items={view.freshness} />
          <section className="mb-7">
            <KpiGrid kpis={view.kpis} />
          </section>
          <ChinaTable regions={view.china} cmpHeader={header} />
          <DomesticTabs at={view.at} kamis={view.kamis} cmpHeader={header} />
          <TrendCharts charts={view.charts} end={view.date} />
          <ImportsTable imports={view.imports} query={query} />
          <section className="mb-7">
            <SectionHead title="중국 마늘 수급" description="중국 농업농촌부 마늘 수급표 · 새로 발표되면 자동으로 읽어 옵니다">
              <Link href="/supply" className={buttonVariants({ variant: "outline", size: "sm" })}>
                발표 목록·고치기
              </Link>
            </SectionHead>
            <SupplyCard supply={view.supply} />
          </section>
        </>
      )}
    </main>
  );
}
