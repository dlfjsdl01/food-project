import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
type JobRow = {
  source: string;
  status: "pending" | "running" | "failed";
  attempts: number;
  run_after: string;
  updated_at: string;
  target: string;
  reason: string | null;
};
type Snapshot = {
  sources: StatusRow[];
  jobs: JobRow[];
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

export default async function AdminPage() {
  const db = await createClient();
  const { data: auth } = await db.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  if ((auth.claims as Claim).app_metadata?.role !== "admin") notFound();

  const { data, error } = await db.rpc("collector_admin_status");
  if (error || !data) throw new Error("관리자 상태를 읽지 못했습니다.");
  const snapshot = data as Snapshot;
  const failed = snapshot.sources.reduce((sum, row) => sum + row.failed_count, 0);
  return (
    <main className="mx-auto grid max-w-[1168px] gap-5 px-4 py-6 text-base sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-muted-foreground">마늘 모니터링 시스템</p>
          <h1 className="text-xl font-bold">수집 관리자</h1>
        </div>
        <Link href="/news?manage=1" className="inline-flex min-h-11 items-center font-semibold text-line-now underline">뉴스 등록·수집 상태</Link>
        <Link href="/" className="inline-flex h-11 items-center underline underline-offset-4">아침 화면으로</Link>
      </header>
      {failed > 0 && (
        <div role="status" className="rounded-lg border border-destructive p-4">
          <strong className="text-destructive">재시도 한도에 도달한 작업 {failed.toLocaleString("ko-KR")}건</strong>
          <p>대기 시간이 끝나면 정기 수집 때 순차적으로 다시 등록합니다.</p>
        </div>
      )}
      <div className="grid gap-4 pc:grid-cols-3">
        {snapshot.sources.map((row) => (
          <Card key={row.source} size="sm">
            <CardHeader><CardTitle>{row.name}</CardTitle></CardHeader>
            <CardContent className="grid gap-2 tabular-nums">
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
      <Card>
        <CardHeader><CardTitle>누락·미공시 후보</CardTitle></CardHeader>
        <CardContent className="grid gap-2">
          <p className="text-sm text-muted-foreground">
            2024년 1월 1일부터 어제까지 비교합니다. KAMIS는 다른 마늘 가격이 조사된 날과 비교합니다.
            휴장, 계절 미공시, 원문 미게시도 포함될 수 있습니다.
          </p>
          {!snapshot.gaps.length && <p>해당 기간에 확인된 공백이 없습니다.</p>}
          {snapshot.gaps.map(({ label, days }) => (
            <details key={label} className="border-t">
              <summary className="cursor-pointer py-3 font-semibold">{label} · {days.length}일</summary>
              <p className="pb-3 text-sm tabular-nums">{ranges(days).reverse().join(", ")}</p>
            </details>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>수집·재시도 현황</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm text-muted-foreground">최근 변경된 미완료 작업 100건까지 표시합니다. 시각은 한국 시간이며 재등록 가능 시각은 실제 실행 시각과 다를 수 있습니다.</p>
          <Table>
            <TableHeader><TableRow>
              {["원천", "대상", "상태", "원인", "시도", "다음 실행 가능 시각"].map((label) => <TableHead key={label}>{label}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>
              {!snapshot.jobs.length && <TableRow><TableCell colSpan={6}>대기 중인 작업이 없습니다.</TableCell></TableRow>}
              {snapshot.jobs.map((job, i) => (
                <TableRow key={job.source + job.updated_at + i}>
                  <TableCell>{labels[job.source] ?? job.source}</TableCell>
                  <TableCell>{job.target?.replace("wholesale", "도매").replace("retail", "소매") ?? "—"}</TableCell>
                  <TableCell><Badge variant={job.status === "failed" ? "destructive" : "outline"}>
                    {job.status === "failed" ? "재등록 대상" : job.status === "running" ? "수집 중" : "대기"}
                  </Badge></TableCell>
                  <TableCell>{job.reason ?? "—"}</TableCell>
                  <TableCell>{job.attempts}/6</TableCell>
                  <TableCell>{job.status === "running" ? "—" : kst.format(new Date(job.run_after))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </main>
  );
}
