"use client";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmt } from "@/lib/dashboard/format";
import type { DashboardView, FrozenCost, ImportRow } from "@/lib/dashboard/model";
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

function FrozenCostNote({ cost }: { cost: FrozenCost }) {
  return (
    <Card className="mb-3 gap-1 px-4 py-3">
      <p className="text-base">
        {cost.month}에 들어온 중국산 냉동 마늘은 관세 27%를 더하면 1kg에 <strong className="whitespace-nowrap tabular-nums">약 {fmt(cost.krwPerKg)}원</strong>입니다.
        {cost.wholesale ? (
          <>
            {" "}
            같은 달 서울 가락시장에서는 수입 냉동 마늘 {fmt(cost.wholesale.tons, 1)}톤이 1kg에 평균{" "}
            <strong className="whitespace-nowrap tabular-nums">{fmt(cost.wholesale.krwPerKg)}원</strong>에 거래됐습니다.
          </>
        ) : null}
      </p>
      <p className="text-sm text-muted-foreground">
        통관비, 보관비, 국내 운송비, 이윤은 넣지 않은 값입니다.{cost.wholesale ? " 두 가격의 차이가 그대로 남는 돈은 아닙니다." : ""}
      </p>
    </Card>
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
      {imports.frozenCost ? <FrozenCostNote cost={imports.frozenCost} /> : null}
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
