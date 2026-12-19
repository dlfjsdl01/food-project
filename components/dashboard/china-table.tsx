"use client";

import { Fragment, useState } from "react";

import { ExplainedHead } from "@/components/ask/explained-head";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableHeader } from "@/components/ui/table";
import type { Explanation } from "@/lib/ask/explain";
import { fmt, topicParticle } from "@/lib/dashboard/format";
import type { ChinaCell, ChinaRegion, Why } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";
import { GRADES, type GradeKey } from "@/supabase/functions/_shared/catalog.ts";

import { ChangeReason } from "./change-reason";
import { Cell, EmptyRow, Figure, Head, PC_ONLY, PHONE_LAST, Row, Second } from "./data-table";
import { AsOfText, CardNote, ChangeText, Chevron, Spark } from "./marks";
import { OptionSelect } from "./option-select";
import { Section } from "./section-nav";

const GRADE_OPTIONS = GRADES.map((g) => ({ value: g.key, label: `${g.ko} (${g.cn})` }));

const range = (c: { low: number; high: number }) => `${fmt(c.low, 2)}–${fmt(c.high, 2)}`;

function GradeDetail({ grade, cell }: { grade: (typeof GRADES)[number]; cell: ChinaCell }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2.5 not-first:border-t pc:grid-cols-1 pc:gap-0.5 pc:border-t-0!">
      <span>
        {grade.ko} <span className="text-sm text-muted-foreground">{grade.cn}</span>
      </span>
      {cell.kind === "price" ? (
        <span className="text-right pc:text-left">
          <span className="block">
            <Figure>{cell.krwPerKg == null ? "–" : fmt(cell.krwPerKg)}</Figure>원/kg
          </span>
          <Second>{range(cell)}위안/근</Second>
          <ChangeText change={cell.change} />
          <AsOfText asOf={cell.asOf} className="block" />
        </span>
      ) : (
        <span className="text-sm text-muted-foreground">시세 없음</span>
      )}
    </li>
  );
}

export function ChinaTable({ regions, why, than, explanation }: { regions: ChinaRegion[]; why: Record<GradeKey, Why | null>; than: string; explanation: Explanation[] }) {
  const [grade, setGrade] = useState<GradeKey>("ybhj");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const gradeName = GRADES.find((g) => g.key === grade)!.ko;
  const listed = regions.flatMap((r) => {
    const cell = r.grades[grade];
    return cell.kind === "price" ? [{ region: r, cell }] : [];
  });
  const absent = regions.filter((r) => r.grades[grade].kind === "none").map((r) => r.ko);
  const toggle = (key: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (!n.delete(key)) n.add(key);
      return n;
    });

  return (
    <Section id="china">
      <ExplainedHead section="china" explanation={explanation} title="중국 산지 시세" description="중국 마늘 시세 사이트(大蒜网)의 하루 시세입니다. 1근(斤)은 500g입니다.">
        <OptionSelect options={GRADE_OPTIONS} value={grade} onChange={(v) => setGrade(v as GradeKey)} label="등급" className="bg-card font-semibold" />
      </ExplainedHead>
      <div className="grid gap-3">
        {why[grade] ? <ChangeReason why={why[grade]} basis={than} row /> : null}
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader>
              <Row>
                <Head>산지</Head>
                <Head className={PC_ONLY}>위안/근</Head>
                <Head>원/kg</Head>
                <Head className={PHONE_LAST}>{than}</Head>
                <Head className={cn(PC_ONLY, "text-left")}>최근 30일</Head>
              </Row>
            </TableHeader>
            <TableBody className="tabular-nums">
              {listed.length ? (
                listed.map(({ region: r, cell }, i) => {
                  const id = `china-${r.key}`;
                  const expanded = open.has(r.key);
                  return (
                    <Fragment key={r.key}>
                      <Row className={cn((expanded || i === listed.length - 1) && "border-b-0")}>
                        <Cell>
                          <Button
                            variant="ghost"
                            aria-expanded={expanded}
                            aria-controls={id}
                            onClick={() => toggle(r.key)}
                            className="h-auto min-h-11 w-full justify-start gap-2.5 rounded-lg border-0 px-0 py-0 text-left leading-snug font-semibold whitespace-normal hover:bg-transparent aria-expanded:bg-transparent"
                          >
                            <Chevron className="text-muted-foreground" />
                            <span>
                              {r.ko} <span className="text-sm font-normal text-muted-foreground">{r.cn}</span>
                              <Second className="pc:hidden">{range(cell)}위안</Second>
                              <AsOfText asOf={cell.asOf} className="block" />
                            </span>
                          </Button>
                        </Cell>
                        <Cell className={PC_ONLY}>{range(cell)}</Cell>
                        <Cell>
                          <Figure>{cell.krwPerKg == null ? "–" : fmt(cell.krwPerKg)}</Figure>
                        </Cell>
                        <Cell className={PHONE_LAST}>
                          <ChangeText change={cell.change} />
                        </Cell>
                        <Cell className={PC_ONLY}>
                          <Spark values={cell.spark} />
                        </Cell>
                      </Row>
                      <Row id={id} hidden={!expanded} className="bg-muted hover:bg-muted">
                        <Cell colSpan={5} className="p-0! whitespace-normal">
                          <ul aria-label={`${r.ko}의 모든 등급`} className="px-4 py-1 pc:grid pc:grid-cols-5 pc:gap-x-5 pc:px-5">
                            {GRADES.map((g) => (
                              <GradeDetail key={g.key} grade={g} cell={r.grades[g.key]} />
                            ))}
                          </ul>
                        </Cell>
                      </Row>
                    </Fragment>
                  );
                })
              ) : (
                <EmptyRow>최근 10일 동안 올라온 {gradeName} 시세가 없습니다.</EmptyRow>
              )}
            </TableBody>
          </Table>
          {listed.length ? (
            <CardNote>
              산지 이름을 누르면 모든 등급을 볼 수 있습니다.
              {absent.length ? ` ${absent.join(", ")}${topicParticle(absent.at(-1)!)} ${gradeName} 시세를 올리지 않습니다.` : ""}
            </CardNote>
          ) : null}
        </Card>
      </div>
    </Section>
  );
}
