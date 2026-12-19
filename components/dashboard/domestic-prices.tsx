"use client";

import { useId, useState } from "react";

import { ExplainedHead } from "@/components/ask/explained-head";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableHeader } from "@/components/ui/table";
import type { Explanation } from "@/lib/ask/explain";
import { fmt, md, weight } from "@/lib/dashboard/format";
import type { AsOf, AtRow, AtView, KamisCell, KamisView } from "@/lib/dashboard/model";

import { Cell, EmptyRow, Figure, Head, Row, Second } from "./data-table";
import { AsOfText, CardNote, ChangeText, FoldButton } from "./marks";
import { Section } from "./section-nav";

function TableTitle({ title, about, date, asOf }: { title: string; about: string; date: string | null; asOf: AsOf }) {
  return (
    <div className="px-4 pt-3.5 pb-1">
      <h3 className="text-base font-bold">{title}</h3>
      <p className="text-sm text-muted-foreground">
        {about}
        {date ? (
          <>
            <span className="max-pc:hidden"> · </span>
            <span className="max-pc:block">{asOf ? <AsOfText asOf={asOf} /> : md(date)}</span>
          </>
        ) : null}
      </p>
    </div>
  );
}

function AtRows({ rows, quiet }: { rows: AtRow[]; quiet?: boolean }) {
  return rows.map((r) => (
    <Row key={`${r.item}|${r.origin}`}>
      <Cell className={quiet ? "text-muted-foreground" : undefined}>
        <span className={quiet ? undefined : "font-semibold"}>{r.item}</span> <span className="text-sm whitespace-nowrap text-muted-foreground">{r.origin}</span>
        <Second>{weight(r.kg)} 거래</Second>
      </Cell>
      <Cell>
        <Figure quiet={quiet}>{fmt(r.avg)}</Figure>
      </Cell>
      <Cell>
        <ChangeText change={r.change} quiet={quiet} />
      </Cell>
    </Row>
  ));
}

function Surveyed({ cell }: { cell: KamisCell | null }) {
  if (!cell) return <span className="text-sm text-muted-foreground">조사 없음</span>;
  return (
    <>
      <Figure>{fmt(cell.krwPerKg)}</Figure>
      <ChangeText change={cell.change} className="block text-sm" />
      <AsOfText asOf={cell.asOf} className="block" />
    </>
  );
}

export function DomesticPrices({ at, kamis, than, withIt, explanation }: { at: AtView; kamis: KamisView; than: string; withIt: string; explanation: Explanation[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const absent = at.absent.length ? `이날 거래가 없던 품목: ${at.absent.join(", ")}` : null;
  return (
    <Section id="domestic">
      <ExplainedHead section="domestic" explanation={explanation} title="국내 시세" />
      <div className="grid items-start gap-3 pc:grid-cols-2">
        <Card className="gap-0 py-0">
          <TableTitle title="도매시장 거래가 (aT)" about="전국 공영도매시장에서 실제 거래된 평균가" date={at.date} asOf={at.asOf} />
          <Table>
            <TableHeader>
              <Row>
                <Head>품목</Head>
                <Head>평균가 (원/kg)</Head>
                <Head>{than}</Head>
              </Row>
            </TableHeader>
            <TableBody className="tabular-nums">
              {at.rows.length ? <AtRows rows={at.rows} /> : <EmptyRow>{at.date ? "1톤 넘게 거래된 품목이 없습니다." : "최근 45일 동안 받은 자료가 없습니다."}</EmptyRow>}
            </TableBody>
            {at.small.length ? (
              <TableBody id={id} hidden={!open} className="border-t tabular-nums">
                <AtRows rows={at.small} quiet />
              </TableBody>
            ) : null}
          </Table>
          {at.small.length ? (
            <FoldButton open={open} onToggle={() => setOpen(!open)} controls={id} className="border-t border-t-border">
              거래가 1톤이 안 되는 품목 {at.small.length}개
            </FoldButton>
          ) : absent ? (
            <CardNote>{absent}</CardNote>
          ) : null}
          {open && at.small.length ? (
            <CardNote>
              거래가 적으면 한두 건에도 평균가가 크게 움직입니다.{absent ? ` ${absent}` : ""}
            </CardNote>
          ) : null}
        </Card>
        <Card className="gap-0 py-0">
          <TableTitle title="도·소매 조사 가격 (KAMIS)" about="농산물유통정보가 조사한 가격" date={kamis.date} asOf={kamis.asOf} />
          <Table>
            <TableHeader>
              <Row>
                <Head>품목</Head>
                <Head>도매 (원/kg)</Head>
                <Head>소매 (원/kg)</Head>
              </Row>
            </TableHeader>
            <TableBody className="tabular-nums">
              {kamis.rows.length ? (
                kamis.rows.map((r) => (
                  <Row key={`${r.name}|${r.variety}`}>
                    <Cell>
                      <span className="font-semibold">{r.name}</span>
                      <Second>{r.variety}</Second>
                    </Cell>
                    <Cell>
                      <Surveyed cell={r.wholesale} />
                    </Cell>
                    <Cell>
                      <Surveyed cell={r.retail} />
                    </Cell>
                  </Row>
                ))
              ) : (
                <EmptyRow>최근 45일 동안 받은 자료가 없습니다.</EmptyRow>
              )}
            </TableBody>
          </Table>
          {kamis.rows.length ? <CardNote>변동은 {withIt} 비교한 값입니다. ‘조사 없음’은 KAMIS가 최근 10일 안에 조사한 값이 없다는 뜻입니다.</CardNote> : null}
        </Card>
      </div>
    </Section>
  );
}
