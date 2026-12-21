import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type CollectorJob = {
  source: string;
  status: "pending" | "running" | "failed" | "recovered";
  attempts: number;
  confirmed_rows?: number | null;
  run_after: string;
  updated_at: string;
  state?: "수집 대기" | "재시도 대기" | "복구 확인" | null;
  target: string;
  reason: string | null;
};

type CollectorJobsProps = {
  jobs: CollectorJob[];
  labels: Record<string, string>;
  formatRunAfter: (value: string) => string;
};

function statusLabel(status: CollectorJob["status"]) {
  return status === "failed" ? "재시도 필요" : status === "running" ? "수집 중" : "재시도 대기";
}

function targetLabel(target: string) {
  return target?.replace("wholesale", "도매").replace("retail", "소매") ?? "—";
}

function Status({ status, state }: { status: CollectorJob["status"]; state: CollectorJob["state"] }) {
  if (state === "복구 확인") return <Badge variant="default">복구 확인</Badge>;
  return <Badge variant={status === "failed" ? "destructive" : "outline"}>{state ?? statusLabel(status)}</Badge>;
}

const queueColumns = ["원천", "대상", "상태", "원인", "시도", "다음 실행 가능 시각"] as const;

export function CollectorJobs({ jobs, labels, formatRunAfter }: CollectorJobsProps) {
  const recovered = jobs[0]?.status === "recovered";
  const columns = recovered ? ["원천", "대상", "상태", "복구 경로", "확인 건수", "확인 시각"] : queueColumns;
  // Use one set of values for the compact and table layouts.
  const rows = jobs.map((job, i) => ({
    key: job.source + job.updated_at + i,
    cells: [
      labels[job.source] ?? job.source,
      targetLabel(job.target),
      <Status key="status" status={job.status} state={job.state} />,
      job.reason ?? "—",
      recovered ? (job.confirmed_rows ?? 0).toLocaleString("ko-KR") + "건" : `${job.attempts}/6`,
      job.status === "running" ? "—" : formatRunAfter(job.run_after),
    ],
  }));
  return (
    <>
      <div className="grid min-w-0 grid-cols-1 gap-3 pc:hidden">
        {!rows.length && <p>대기 중인 작업이 없습니다.</p>}
        {rows.map(({ key, cells }) => (
          <article className="min-w-0 rounded-lg border p-3 [overflow-wrap:anywhere]" key={key}>
            <dl className="grid grid-cols-1 gap-2">
              {columns.map((label, index) => (
                <div key={label} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <dt className="min-w-10 font-semibold text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 flex-[1_1_9rem]">{cells[index]}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
      <div className="min-w-0 max-pc:hidden">
        <Table>
          <TableHeader><TableRow>
            {columns.map((label) => <TableHead key={label}>{label}</TableHead>)}
          </TableRow></TableHeader>
          <TableBody>
            {!rows.length && <TableRow><TableCell colSpan={columns.length}>대기 중인 작업이 없습니다.</TableCell></TableRow>}
            {rows.map(({ key, cells }) => (
              <TableRow key={key}>
                {cells.map((value, index) => (
                  <TableCell key={columns[index]} className={index === 1 || index === 3 ? "max-w-xs whitespace-normal [overflow-wrap:anywhere]" : undefined}>
                    {value}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
