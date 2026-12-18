"use client";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmt } from "@/lib/dashboard/format";
import type { DashboardView, ImportRow } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { ChangeText, SectionHead } from "./marks";
import { OptionSelect } from "./option-select";
import { SwipeHint } from "./swipe-hint";
import { type DashboardQuery, useDashboardUrl } from "./use-dashboard-url";

const CELL = "px-3 py-2.5";
const HEAD = cn(CELL, "text-sm text-muted-foreground");

function Row({ r, total }: { r: ImportRow; total?: boolean }) {
  return (
    <TableRow className={cn("hover:bg-transparent", total && "bg-muted font-semibold hover:bg-muted")}>
      {total ? (
        <TableCell colSpan={2} className={CELL}>
          합계
        </TableCell>
      ) : (
        <>
          <TableCell className={CELL}>{r.countryName}</TableCell>
          <TableCell className={CELL}>{r.item}</TableCell>
        </>
      )}
      <TableCell className={cn(CELL, "text-right")}>{fmt(r.tons, 1)}톤</TableCell>
      <TableCell className={cn(CELL, "text-right")}>{fmt(r.kusd, 1)}천 달러</TableCell>
      <TableCell className={cn(CELL, "text-right")}>{r.usdPerKg == null ? "–" : fmt(r.usdPerKg, 2)}</TableCell>
      <TableCell className={cn(CELL, "text-right")}>{r.krwPerKg == null ? "–" : fmt(r.krwPerKg)}</TableCell>
      <TableCell className={cn(CELL, "text-right")}>{r.noLastYear ? <Badge variant="secondary">작년 같은 달 수입 없음</Badge> : <ChangeText change={r.yoy} />}</TableCell>
    </TableRow>
  );
}

export function ImportsTable({ imports, query }: { imports: DashboardView["imports"]; query: DashboardQuery }) {
  const { go, pending } = useDashboardUrl(query);
  const monthOptions = imports.options.map((o) => ({ value: o.ym, label: o.label }));
  const countryOptions = [{ value: "all", label: "모든 수출국" }, ...imports.countries.map((c) => ({ value: c.code, label: c.name }))];
  return (
    <section className="mb-7">
      <SectionHead title="한국 마늘 수입" description="관세청 수출입 통계입니다. 매달 15일쯤 지난달 자료가 확정됩니다. 금액은 운임과 보험료를 포함한 도착 가격(CIF)입니다.">
        {imports.selected ? (
          <div className="flex flex-wrap items-center gap-2">
            <OptionSelect
              label="수입 월"
              options={monthOptions}
              value={imports.selected}
              onChange={(v) => go({ ym: v === imports.options[0]?.ym ? undefined : v })}
            />
            <OptionSelect label="수출국" options={countryOptions} value={imports.country} onChange={(v) => go({ country: v === "all" ? undefined : v })} />
          </div>
        ) : null}
      </SectionHead>
      <SwipeHint />
      <Card className={cn("gap-0 py-0 transition-opacity", pending && "opacity-60")}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={HEAD}>수출국</TableHead>
              <TableHead className={HEAD}>품목</TableHead>
              <TableHead className={cn(HEAD, "text-right")}>수입량</TableHead>
              <TableHead className={cn(HEAD, "text-right")}>수입 금액</TableHead>
              <TableHead className={cn(HEAD, "text-right")}>1kg당 가격 (달러)</TableHead>
              <TableHead className={cn(HEAD, "text-right")}>1kg당 가격 (원)</TableHead>
              <TableHead className={cn(HEAD, "text-right")}>작년 같은 달보다 수입량</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {imports.rows.length ? (
              <>
                {imports.rows.map((r) => (
                  <Row key={`${r.country}|${r.hsCode}`} r={r} />
                ))}
                {imports.total ? <Row r={imports.total} total /> : null}
              </>
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={7} className={cn(CELL, "text-center text-muted-foreground")}>
                  {imports.selected ? "이달에는 마늘 수입 기록이 없습니다." : "아직 확정된 수입 통계가 없습니다."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </section>
  );
}
