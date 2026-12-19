"use client";

import { useId, useState } from "react";

import { ExplainedHead } from "@/components/ask/explained-head";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableFooter, TableHeader } from "@/components/ui/table";
import type { Explanation } from "@/lib/ask/explain";
import { fmt, importWeight } from "@/lib/dashboard/format";
import type { DashboardView, FrozenCost, ImportRow } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { ChangeReason } from "./change-reason";
import { Cell, EmptyRow, Figure, Head, PC_ONLY, PHONE_LAST, Row, Second } from "./data-table";
import { CardNote, ChangeText, FoldButton } from "./marks";
import { OptionSelect } from "./option-select";
import { Section } from "./section-nav";
import { type DashboardQuery, useDashboardUrl } from "./use-dashboard-url";

function Yoy({ row, quiet, short }: { row: ImportRow; quiet?: boolean; short?: boolean }) {
  if (typeof row.yoy === "string") {
    const none = row.yoy === "unknown" ? "1년 전 자료 없음" : short ? "작년 수입 없음" : "작년 같은 달 수입 없음";
    return <ChangeText change={null} none={none} />;
  }
  return <ChangeText change={row.yoy} quiet={quiet} />;
}

function ImportCells({ row: r, quiet }: { row: ImportRow; quiet?: boolean }) {
  const usd = r.usdPerKg == null ? "–" : `${fmt(r.usdPerKg, 2)}달러`;
  return (
    <>
      <Cell className={quiet ? "text-muted-foreground" : undefined}>
        <span className={quiet ? undefined : "font-semibold"}>{r.item}</span>
        {r.countryName ? (
          <Second>
            {r.countryName}
            {r.itemNote ? ` · ${r.itemNote}` : ""}
          </Second>
        ) : null}
      </Cell>
      <Cell>
        <Figure quiet={quiet}>{importWeight(r.kg)}</Figure>
        <span className="block text-sm pc:hidden">
          <Yoy row={r} quiet={quiet} short />
        </span>
      </Cell>
      <Cell className={PC_ONLY}>
        <Yoy row={r} quiet={quiet} />
      </Cell>
      <Cell className={cn(PHONE_LAST, quiet && "text-muted-foreground")}>
        {r.krwPerKg == null ? (
          "–"
        ) : (
          <>
            <Figure quiet={quiet}>{fmt(r.krwPerKg)}</Figure>원
          </>
        )}
        <Second className="pc:hidden">{usd}</Second>
      </Cell>
      <Cell className={cn(PC_ONLY, quiet && "text-muted-foreground")}>{usd}</Cell>
      <Cell className={cn(PC_ONLY, quiet && "text-muted-foreground")}>{fmt(r.kusd, 1)}천 달러</Cell>
    </>
  );
}

function Bar({ name, value, parts }: { name: string; value: string; parts: { percent: number; className: string }[] }) {
  return (
    <>
      <p className="flex items-baseline justify-between gap-2.5">
        <span>{name}</span>
        <strong className="text-xl font-bold whitespace-nowrap tabular-nums">{value}</strong>
      </p>
      <div aria-hidden className="mt-1 flex h-4.5 gap-0.5">
        {parts.map((p) => (
          <span key={p.className} className={cn("h-full last:rounded-r-sm", p.className)} style={{ width: `${p.percent.toFixed(1)}%` }} />
        ))}
      </div>
    </>
  );
}

/** The landed price and the duty joined in one bar, above what the same month's imports sold for at 가락. */
function FrozenCostCard({ cost }: { cost: FrozenCost }) {
  const full = Math.max(cost.total, cost.wholesale?.krwPerKg ?? 0);
  const percent = (v: number) => (v / full) * 100;
  const key = (className: string) => <span aria-hidden className={cn("mr-1.5 inline-block size-3 rounded-[3px]", className)} />;
  return (
    <Card className="gap-3 px-4 py-3.5 text-base">
      <h3 className="font-bold">{cost.month}에 들어온 중국산 냉동 마늘, 1kg 값</h3>
      <div>
        <Bar
          name="관세까지 더한 수입 가격"
          value={`약 ${fmt(cost.total)}원`}
          parts={[
            { percent: percent(cost.price), className: "bg-line-now" },
            { percent: percent(cost.duty), className: "bg-line-now/45" },
          ]}
        />
        <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-muted-foreground tabular-nums">
          <span>
            {key("bg-line-now")}수입 가격 {fmt(cost.price)}원
          </span>
          <span>
            {key("bg-line-now/45")}관세 27% {fmt(cost.duty)}원
          </span>
        </p>
      </div>
      {cost.wholesale ? (
        <div>
          <Bar name="서울 가락시장 거래가" value={`${fmt(cost.wholesale.krwPerKg)}원`} parts={[{ percent: percent(cost.wholesale.krwPerKg), className: "bg-line-prev" }]} />
          <p className="mt-1.5 text-sm text-muted-foreground">같은 달 거래된 수입 냉동 마늘 {fmt(cost.wholesale.tons, 1)}톤의 평균입니다</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">같은 달 가락시장의 수입 냉동 마늘 거래 기록이 없습니다.</p>
      )}
      <p className="text-sm text-muted-foreground">
        통관비, 보관비, 국내 운송비, 이윤은 넣지 않은 값입니다.{cost.wholesale ? " 두 가격의 차이가 그대로 남는 돈은 아닙니다." : ""}
      </p>
    </Card>
  );
}

export function ImportsTable({ imports, query, explanation }: { imports: DashboardView["imports"]; query: DashboardQuery; explanation: Explanation[] }) {
  const { go, pending } = useDashboardUrl(query);
  const [open, setOpen] = useState(false);
  const id = useId();
  const monthOptions = imports.options.map((o) => ({ value: o.ym, label: o.label }));
  const countryOptions = [{ value: "all", label: "모든 수출국" }, ...imports.countries.map((c) => ({ value: c.code, label: c.name }))];
  const rowKey = (r: ImportRow) => `${r.country}|${r.hsCode}`;
  return (
    <Section id="imports">
      <ExplainedHead section="imports" explanation={explanation} title="한국 마늘 수입" description="관세청 통계입니다. 매달 15일쯤 지난달 자료가 나옵니다.">
        {imports.selected ? (
          <div className="flex flex-wrap items-center gap-2">
            <OptionSelect
              label="수입 월"
              options={monthOptions}
              value={imports.selected}
              onChange={(v) => go({ ym: v === imports.options[0]?.ym ? undefined : v })}
              className="bg-card font-semibold"
            />
            <OptionSelect label="수출국" options={countryOptions} value={imports.country} onChange={(v) => go({ country: v === "all" ? undefined : v })} className="bg-card font-semibold" />
          </div>
        ) : null}
      </ExplainedHead>
      <div aria-busy={pending} className={cn("grid gap-3 transition-opacity", pending && "opacity-60")}>
        {imports.frozenCost ? (
          <div className={cn("grid gap-3", imports.frozenWhy && "pc:grid-cols-2")}>
            <FrozenCostCard cost={imports.frozenCost} />
            {imports.frozenWhy ? <ChangeReason why={imports.frozenWhy} /> : null}
          </div>
        ) : null}
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader>
              <Row>
                <Head>품목</Head>
                <Head>
                  수입량
                  <span className="block pc:hidden">작년 같은 달보다</span>
                </Head>
                <Head className={PC_ONLY}>작년 같은 달보다 수입량</Head>
                <Head className={PHONE_LAST}>
                  1kg 값
                  <span className="block pc:hidden">원 / 달러</span>
                </Head>
                <Head className={PC_ONLY}>1kg 값 (달러)</Head>
                <Head className={PC_ONLY}>수입 금액</Head>
              </Row>
            </TableHeader>
            <TableBody className="tabular-nums">
              {imports.rows.length ? (
                imports.rows.map((r) => (
                  <Row key={rowKey(r)}>
                    <ImportCells row={r} />
                  </Row>
                ))
              ) : (
                <EmptyRow>{!imports.selected ? "아직 확정된 수입 통계가 없습니다." : imports.small.length ? "1톤 넘게 들어온 품목이 없습니다." : "이달에는 마늘 수입 기록이 없습니다."}</EmptyRow>
              )}
            </TableBody>
            {imports.small.length ? (
              <TableBody id={id} hidden={!open} className="border-t tabular-nums">
                {imports.small.map((r) => (
                  <Row key={rowKey(r)}>
                    <ImportCells row={r} quiet />
                  </Row>
                ))}
              </TableBody>
            ) : null}
            {imports.total ? (
              <TableFooter className="bg-muted font-bold tabular-nums">
                <Row>
                  <ImportCells row={imports.total} />
                </Row>
              </TableFooter>
            ) : null}
          </Table>
          {imports.small.length ? (
            <FoldButton open={open} onToggle={() => setOpen(!open)} controls={id} className="border-t border-t-border">
              1톤이 안 되는 수입 {imports.small.length}건 {open ? "접기" : "보기"}
            </FoldButton>
          ) : null}
          <CardNote>
            1kg 값은 운임과 보험료를 포함한 도착 <span className="whitespace-nowrap">가격(CIF)입니다.</span>
          </CardNote>
        </Card>
      </div>
    </Section>
  );
}
