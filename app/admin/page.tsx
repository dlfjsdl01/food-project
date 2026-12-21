import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { marketUrl } from "@/supabase/functions/_shared/at_public";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CollectorJobs, type CollectorJob } from "@/components/admin/collector-jobs";
import { CollectorAutoRefresh } from "@/components/admin/collector-auto-refresh";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "수집 상태 · 마늘 모니터링 시스템" };

type Claim = { app_metadata?: { role?: string } };
type StatusRow = {
  name: string;
  source: "at" | "kamis" | "china";
  latest_date: string | null;
  last_coverage: string | null;
  pending_count: number;
  running_count: number;
  failed_count: number;
};
type Snapshot = {
  sources: StatusRow[];
  gaps: { label: string; days: string[] }[];
  kamis_last: (string | null)[];
  specs: number;
};
const coverage = { at: "32개 시장 마감", kamis: "깐마늘 도·소매 동시 조사", china: "원문 기준일" };
const labels: Record<string, string> = {
  at: "aT 정산", kamis: "KAMIS", "china-list": "중국 목록", "china-article": "중국 원문", "china-reparse": "중국 규격",
};
const kst = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });

function ranges(values: string[]): string[] {
  const days = [...new Set(values)].sort();
  const out: string[] = [];
  for (let i = 0; i < days.length; i++) {
    const start = days[i];
    let end = days[i];
    while (days[i + 1] && new Date(`${days[i + 1]}T00:00:00Z`).getTime() - new Date(`${end}T00:00:00Z`).getTime() === 86_400_000) end = days[++i];
    out.push(end === start ? end : `${start}~${end}`);
  }
  return out;
}

type AdminSearchParams = { status?: string; source?: string; page?: string };

export default async function AdminPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  const params = await searchParams;
  const db = await createClient();
  const { data: auth } = await db.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  if ((auth.claims as Claim).app_metadata?.role !== "admin") notFound();

  const status = ["pending", "running", "failed", "recovered"].includes(params.status ?? "") ? params.status! : "";
  const source = typeof params.source === "string" && Object.hasOwn(labels, params.source) ? params.source : "";
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page ?? "1", 10) || 1));
  const [summary, jobsResult] = await Promise.all([
    db.rpc("collector_admin_status"),
    db.rpc("collector_admin_jobs", { p_status: status, p_source: source, p_offset: (page - 1) * 100, p_limit: 100 }),
  ]);
  if (summary.error || !summary.data) throw new Error("관리자 상태를 읽지 못했습니다.");
  const snapshot = summary.data as Snapshot;
  const failed = snapshot.sources.reduce((sum, row) => sum + row.failed_count, 0);
  const jobsPage = jobsResult.error ? null : jobsResult.data as { jobs: CollectorJob[]; has_more: boolean; at_public?: { trade_date: string; markets: number; rows: number }[] } | null;
  const filterUrl = (nextPage: number) => {
    const q = new URLSearchParams();
    if (status) q.set("status", status);
    if (source) q.set("source", source);
    if (nextPage > 1) q.set("page", String(nextPage));
    return "/admin" + (q.size ? "?" + q : "") + "#jobs";
  };
  return (
    <main className="mx-auto grid max-w-[1168px] grid-cols-1 gap-5 px-4 py-6 text-base [overflow-wrap:anywhere] sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-muted-foreground">마늘 모니터링 시스템</p>
          <h1 className="text-xl font-bold">수집 관리자</h1>
        </div>
        <Link href="/news?manage=1" className="inline-flex min-h-11 items-center font-semibold text-line-now underline">뉴스 등록·수집 상태</Link>
        <Link href="/" className="inline-flex min-h-11 items-center underline underline-offset-4">아침 화면으로</Link>
      </header>
      {failed > 0 && (
        <div role="status" className="rounded-lg border border-destructive p-4">
          <strong className="text-destructive">재시도 한도에 도달한 작업 {failed.toLocaleString("ko-KR")}건</strong>
          <p>대기 시간이 끝나면 정기 수집 때 순차적으로 다시 등록합니다.</p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 pc:grid-cols-3">
        {snapshot.sources.map((row) => (
          <Card key={row.source} size="sm">
            <CardHeader><CardTitle>{row.name}</CardTitle></CardHeader>
            <CardContent className="grid min-w-0 grid-cols-1 gap-2 tabular-nums">
              <p>최근 가격 <strong className="text-xl">{row.latest_date ?? "기록 없음"}</strong></p>
              <p>{coverage[row.source]} {row.last_coverage ?? "기록 없음"}</p>
              <p>대기 {row.pending_count} · 수집 중 {row.running_count} · 실패 {row.failed_count}</p>
              {row.source === "kamis" && <div className="text-sm text-muted-foreground">
                {["피마늘 도매", "깐마늘 도매", "깐마늘 소매"].map((label,i) =>
                  <p key={label}>{label} {snapshot.kamis_last[i] ?? "기록 없음"}</p>)}
              </div>}
              {row.source === "china" && <p className="text-sm text-muted-foreground">
                5등급 외 별도 규격 {snapshot.specs.toLocaleString("ko-KR")}건
              </p>}
            </CardContent>
          </Card>
        ))}
      </div>
      {!!jobsPage?.at_public?.length && (
        <Card>
          <CardHeader><CardTitle>aT 공개 거래현황 · 정산 API 대조 대기</CardTitle></CardHeader>
          <CardContent className="grid min-w-0 gap-2">
            <p className="text-sm text-muted-foreground">공개표에서 마늘쫑을 제외한 내역입니다. 최근 7개 날짜까지 표시합니다.
              집계 단위가 달라 정산 시세와 복구 건수에서 제외합니다. 날짜를 누르면 aT 원문이 열립니다.</p>
            {jobsPage.at_public.map((day) => (
              <a key={day.trade_date} className="flex min-h-11 flex-wrap items-center gap-x-3 border-t py-2 tabular-nums"
                href={marketUrl(day.trade_date)} target="_blank" rel="noopener noreferrer">
                <span className="underline">{day.trade_date} ↗</span><span>거래 시장 {day.markets}곳 · {day.rows}행</span>
              </a>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>누락·미공시 후보</CardTitle></CardHeader>
        <CardContent className="grid min-w-0 grid-cols-1 gap-2">
          <p className="text-sm text-muted-foreground">
            2024년 1월 1일부터 어제까지 비교합니다. KAMIS는 다른 마늘 가격이 조사된 날과 비교합니다.
            휴장, 계절 미공시, 원문 미게시도 포함될 수 있습니다.
          </p>
          {!snapshot.gaps.length && <p>해당 기간에 확인된 공백이 없습니다.</p>}
          {snapshot.gaps.map(({ label, days }) => (
            <details key={label} className="min-w-0 border-t">
              <summary className="cursor-pointer py-3 font-semibold">{label} · {days.length}일</summary>
              <p className="pb-3 text-sm tabular-nums">{ranges(days).reverse().join(", ")}</p>
            </details>
          ))}
        </CardContent>
      </Card>
      <Card id="jobs" className="min-w-0 scroll-mt-3">
        <CardHeader><CardTitle>수집·재시도 현황</CardTitle></CardHeader>
        <CardContent className="grid min-w-0 grid-cols-1 gap-3">
          <p className="text-sm text-muted-foreground">재시도 대기는 다시 수집할 예정인 작업입니다. 복구 확인에는 이력 기록을 시작한 뒤 새로 저장된 KAMIS 가격과
            32개 시장의 마감 자료가 확인된 aT 거래만 표시합니다. 공식 웹에서 복구해도 API는 다시 확인합니다.
            시각은 한국 시간이며 실제 실행 시각은 달라질 수 있습니다.</p>
          <form action="/admin#jobs" key={filterUrl(page)} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3" aria-label="수집 작업 필터">
            <label className="min-w-0">상태
              <select name="status" defaultValue={status} className="mt-1 block min-h-11 w-full min-w-0 rounded-md border bg-card px-3 text-base">
                <option value="">미완료 전체</option><option value="pending">대기</option>
                <option value="running">수집 중</option><option value="failed">실패</option><option value="recovered">복구 확인</option>
              </select>
            </label>
            <label className="min-w-0">원천
              <select name="source" defaultValue={source} className="mt-1 block min-h-11 w-full min-w-0 rounded-md border bg-card px-3 text-base">
                <option value="">전체</option>
                {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <Button className="h-auto min-h-11 self-end whitespace-normal" type="submit">필터 적용</Button>
          </form>
          <div className="flex flex-wrap gap-x-4 text-sm">
            <Link href="/admin?status=recovered#jobs" className="inline-flex min-h-11 items-center underline">복구 확인 내역</Link>
            <a href="https://at.agromarket.kr/domeinfo/marketTradeStatus.do" target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center underline">aT 도매시장 거래현황 ↗</a>
          </div>
          <CollectorAutoRefresh />
          {!jobsPage ? <p role="alert">작업 목록을 불러오지 못했습니다. 잠시 뒤 새로고침하세요.</p> : (
            <>
              <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="수집 작업 페이지">
                {page > 1 && <Link href={filterUrl(page - 1)} className="inline-flex min-h-11 items-center underline">이전 100건</Link>}
                <span>{page}페이지 · {jobsPage.jobs.length}건</span>
                {jobsPage.has_more && <Link href={filterUrl(page + 1)} className="inline-flex min-h-11 items-center underline">다음 100건</Link>}
              </nav>
              {jobsPage.jobs.length ? (
                <CollectorJobs jobs={jobsPage.jobs} labels={labels} formatRunAfter={(value) => kst.format(new Date(value))} />
              ) : <p>조건에 맞는 작업이 없습니다. <Link className="inline-flex min-h-11 items-center underline" href="/admin#jobs">전체 보기</Link></p>}
              {jobsPage.has_more && <Link href={filterUrl(page + 1)} className="inline-flex min-h-11 items-center underline">다음 100건 보기</Link>}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
