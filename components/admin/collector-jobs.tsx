import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type CollectorJob = {
  source: string;
  status: "pending" | "running" | "failed";
  attempts: number;
  run_after: string;
  updated_at: string;
  target: string;
  reason: string | null;
};

type CollectorJobsProps = {
  jobs: CollectorJob[];
  labels: Record<string, string>;
  formatRunAfter: (value: string) => string;
};

function statusLabel(status: CollectorJob["status"]) {
  return status === "failed" ? "재등록 대상" : status === "running" ? "수집 중" : "대기";
}

function targetLabel(target: string) {
  return target?.replace("wholesale", "도매").replace("retail", "소매") ?? "—";
}

function Status({ status }: { status: CollectorJob["status"] }) {
  return <Badge variant={status === "failed" ? "destructive" : "outline"}>{statusLabel(status)}</Badge>;
}

const columns = ["원천", "대상", "상태", "원인", "시도", "다음 실행 가능 시각"] as const;

export function CollectorJobs({ jobs, labels, formatRunAfter }: CollectorJobsProps) {
  // Use one set of values for the compact and table layouts.
  const rows = jobs.map((job, i) => ({
    key: job.source + job.updated_at + i,
    cells: [
      labels[job.source] ?? job.source,
      targetLabel(job.target),
      <Status key="status" status={job.status} />,
      job.reason ?? "—",
      `${job.attempts}/6`,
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
