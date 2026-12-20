import { Calendar03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ReturnToPlace } from "@/components/ask/ask-link";
import { CuriousCard } from "@/components/ask/question-list";
import { ChinaTable } from "@/components/dashboard/china-table";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { DomesticPrices } from "@/components/dashboard/domestic-prices";
import { ImportsTable } from "@/components/dashboard/imports-table";
import { InsightCard } from "@/components/dashboard/insight-card";
import { PeriodSummary } from "@/components/dashboard/period-summary";
import { CompareTabs, FreshnessSummary, KpiGroupCard, LateAlert } from "@/components/dashboard/overview";
import { SectionNav } from "@/components/dashboard/section-nav";
import { SupplySection } from "@/components/dashboard/supply-card";
import { TrendCharts } from "@/components/dashboard/trend-charts";
import type { DashboardQuery } from "@/components/dashboard/use-dashboard-url";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { explanations } from "@/lib/ask/explain";
import { askModel } from "@/lib/ask/config";
import { curious, fixedQuestions, jinxiangQuotes } from "@/lib/ask/fixed";
import { NO_EXTRA, loadAskExtra } from "@/lib/ask/load";
import { ymd } from "@/lib/dashboard/format";
import { loadDashboard } from "@/lib/dashboard/load";
import { CMP, DEFAULT_CMP, buildDashboard, pickCmp } from "@/lib/dashboard/model";
import { loadBrief } from "@/lib/supply-news/read";
import { todayKst } from "@/lib/supply-news/model";
import { createClient } from "@/lib/supabase/server";
import { RECORD_START } from "@/supabase/functions/_shared/catalog.ts";

const first = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

const WRAP = "mx-auto w-full max-w-[1168px] px-4 sm:px-6";

export default async function MorningPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  const isAdmin = (auth.claims as { app_metadata?: { role?: string } }).app_metadata?.role === "admin";
  const freeAsk = !!askModel(isAdmin) && !!process.env.CLOUDFLARE_ACCOUNT_ID && !!process.env.CLOUDFLARE_AI_TOKEN;

  const cmp = pickCmp(first(sp.cmp));
  const query: DashboardQuery = { date: first(sp.date), cmp: cmp === DEFAULT_CMP ? undefined : cmp, ym: first(sp.ym), country: first(sp.country) };
  const input = await loadDashboard(supabase, { date: query.date, cmp, ym: query.ym ?? null, country: query.country ?? null });
  const view = buildDashboard(input);
  const { than, withIt } = CMP[view.cmp];
  const header = <DashboardHeader title={view.title} subtitle={view.subtitle} date={view.date} latest={view.latest} query={query} isAdmin={isAdmin} />;

  if (view.beforeRecord) {
    return (
      <main className={WRAP}>
        {header}
        <Card className="mt-3 mb-10">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} />
              </EmptyMedia>
              <EmptyTitle className="text-xl font-bold">
                <h2>{ymd(view.date)}의 기록은 없습니다</h2>
              </EmptyTitle>
              <EmptyDescription className="text-base">{ymd(RECORD_START)}부터의 자료를 모아 두었습니다.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Link href={query.cmp ? `/?cmp=${query.cmp}` : "/"} className={buttonVariants({ variant: "outline" })}>
                가장 최근 날짜로 돌아가기
              </Link>
            </EmptyContent>
          </Empty>
        </Card>
      </main>
    );
  }

  // Current news can be newer than the latest available market price.
  const newsDate = query.date ? view.date : todayKst();
  const news = await loadBrief(supabase, newsDate, isAdmin).catch(() => null);
  const explain = explanations(jinxiangQuotes(input).at(-1) ?? null);
  // answers are always about the latest day, so a past day offers no questions
  const questions =
    view.date === view.latest
      ? curious(
          fixedQuestions(
            input,
            view,
            await loadAskExtra(supabase, input).catch((e) => {
              console.error("morning questions:", e);
              return NO_EXTRA;
            }),
          ),
        ).map(({ key, q }) => ({ key, q }))
      : [];

  return (
    <>
      <ReturnToPlace />
      <div className={WRAP}>{header}</div>
      <SectionNav place="top" />
      <main className={`${WRAP} pb-7 text-base`}>
        <section id="top" tabIndex={-1} aria-label="한눈에 보기" className="grid items-start gap-x-6 outline-none pc:mt-4.5 pc:grid-cols-[minmax(0,1fr)_356px]">
          <div className="grid gap-3 pc:order-2">
            <LateAlert alerts={view.alerts} />
            <InsightCard insight={view.insight} />
            {questions.length ? <CuriousCard questions={questions} free={freeAsk} className="max-pc:hidden" /> : null}
            <FreshnessSummary items={view.freshness} className="max-pc:hidden" />
            <PeriodSummary news={news} className="max-pc:hidden" />
          </div>
          <div className="max-pc:mt-3.5">
            <CompareTabs cmp={view.cmp} query={query} />
            <KpiGroupCard group={view.daily} className="pc:grid-cols-2" />
            <KpiGroupCard group={view.monthly} className="pc:grid-cols-3" />
            <FreshnessSummary items={view.freshness} className="mt-3 pc:hidden" />
            {questions.length ? <CuriousCard questions={questions} free={freeAsk} className="mt-3 pc:hidden" /> : null}
            <PeriodSummary news={news} className="mt-3 pc:hidden" />
          </div>
        </section>
        <ChinaTable regions={view.china} why={view.chinaWhy} than={than} explanation={explain.china} />
        <DomesticPrices at={view.at} kamis={view.kamis} than={than} withIt={withIt} explanation={explain.domestic} />
        <TrendCharts charts={view.charts} explanation={explain.trend} />
        <ImportsTable imports={view.imports} query={query} explanation={explain.imports} />
        <SupplySection supply={view.supply} explanation={explain.supply} />
      </main>
      <SectionNav place="bottom" />
    </>
  );
}
