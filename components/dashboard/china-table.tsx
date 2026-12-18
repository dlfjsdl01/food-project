"use client";

import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Fragment, useState } from "react";

import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmt, md, mdPlain, weekday } from "@/lib/dashboard/format";
import type { ChinaCell, ChinaRegion } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";
import { GRADES, type GradeKey } from "@/supabase/functions/_shared/catalog.ts";

import { AsOf, ChangeText, SectionHead } from "./marks";
import { OptionSelect } from "./option-select";

const GRADE_OPTIONS = GRADES.map((g) => ({ value: g.key, label: `${g.ko} (${g.cn})` }));
// narrow phones keep 산지, 원/kg, 변동 and 기준일; the 元 range moves into the expanded row
const WIDE_ONLY = "max-[480px]:hidden";
const CELL = "px-3 py-2.5 max-[480px]:px-[7px]";

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="text-sm text-muted-foreground">–</span>;
  const w = 84;
  const h = 22;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (w - 2) + 1).toFixed(1)},${(max === min ? h / 2 : h - 2 - ((v - min) / (max - min)) * (h - 4)).toFixed(1)}`);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="block">
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth={1.5} />
    </svg>
  );
}

/** The date of a value; on phones a late mark goes under the date so the table keeps its width. */
function DateMark({ date, late }: { date: string | null; late: boolean }) {
  if (!date) return <AsOf late={late}>자료 없음</AsOf>;
  return (
    <AsOf late={late}>
      {mdPlain(date)}
      <span className="max-[480px]:block">({weekday(date)})</span>
      {late ? (
        <>
          <span className="max-[480px]:hidden"> · </span>
          <span className="max-[480px]:block">새 자료 없음</span>
        </>
      ) : null}
    </AsOf>
  );
}

function DetailItem({ grade, cell }: { grade: (typeof GRADES)[number]; cell: ChinaCell }) {
  return (
    <div className="rounded-md border bg-card px-2.5 py-2 text-sm whitespace-normal">
      <span className="text-muted-foreground">
        {grade.ko} {grade.cn}
      </span>
      {cell.kind === "price" ? (
        <>
          <b className="my-0.5 block text-base font-semibold tabular-nums">
            {fmt(cell.low, 2)}–{fmt(cell.high, 2)} 위안/근
          </b>
          <span className="tabular-nums">
            {cell.krwPerKg == null ? "–" : `${fmt(cell.krwPerKg)}원/kg`} · <ChangeText change={cell.change} />
          </span>
          {cell.late ? (
            <span className="mt-0.5 block">
              <AsOf late>{md(cell.date)} · 새 자료 없음</AsOf>
            </span>
          ) : null}
        </>
      ) : (
        <b className="my-0.5 block text-base font-semibold text-muted-foreground">시세 없음</b>
      )}
    </div>
  );
}

export function ChinaTable({ regions, cmpHeader }: { regions: ChinaRegion[]; cmpHeader: string }) {
  const [grade, setGrade] = useState<GradeKey>("ybhj");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const gradeName = GRADES.find((g) => g.key === grade)!.ko;
  const toggle = (key: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  return (
    <section className="mb-7">
      <SectionHead title="중국 산지 시세" description="중국 마늘 시세 사이트(大蒜网)의 산지별 하루 시세입니다. 원화는 그날 환율로 바꾼 값이고, 1근(斤)은 500g입니다.">
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
          등급
          <OptionSelect options={GRADE_OPTIONS} value={grade} onChange={(v) => setGrade(v as GradeKey)} label="등급" />
        </label>
      </SectionHead>
      <Card className="gap-0 py-0">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(CELL, "text-sm text-muted-foreground")}>산지</TableHead>
              <TableHead className={cn(CELL, WIDE_ONLY, "text-right text-sm text-muted-foreground")}>가격 (위안/근)</TableHead>
              <TableHead className={cn(CELL, "text-right text-sm text-muted-foreground")}>원화 (원/kg)</TableHead>
              <TableHead className={cn(CELL, "text-right text-sm text-muted-foreground")}>{cmpHeader}</TableHead>
              <TableHead className={cn(CELL, WIDE_ONLY, "text-sm text-muted-foreground")}>최근 30일</TableHead>
              <TableHead className={cn(CELL, "text-sm text-muted-foreground")}>기준일</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {regions.map((r) => {
              const cell = r.grades[grade];
              const id = `china-${r.key}`;
              const expanded = open.has(r.key);
              return (
                <Fragment key={r.key}>
                  <TableRow className="hover:bg-transparent">
                    <TableCell className={CELL}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={id}
                        onClick={() => toggle(r.key)}
                        className="inline-flex min-h-11 items-center gap-1.5 text-left outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} aria-hidden className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-90")} />
                        {r.ko}
                        <span className="text-sm text-muted-foreground max-[480px]:hidden">{r.cn}</span>
                      </button>
                    </TableCell>
                    {cell.kind === "price" ? (
                      <>
                        <TableCell className={cn(CELL, WIDE_ONLY, "text-right")}>
                          {fmt(cell.low, 2)}–{fmt(cell.high, 2)}
                        </TableCell>
                        <TableCell className={cn(CELL, "text-right")}>{cell.krwPerKg == null ? "–" : fmt(cell.krwPerKg)}</TableCell>
                        <TableCell className={cn(CELL, "text-right")}>
                          <ChangeText change={cell.change} />
                        </TableCell>
                        <TableCell className={cn(CELL, WIDE_ONLY)}>
                          <Spark values={cell.spark} />
                        </TableCell>
                        <TableCell className={CELL}>
                          <DateMark date={cell.date} late={cell.late} />
                        </TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell colSpan={3} className={cn(CELL, "text-right whitespace-normal text-muted-foreground")}>
                          <span className="max-[480px]:hidden">이 산지는 {gradeName} 시세를 올리지 않습니다</span>
                          <span className="min-[481px]:hidden">이 등급 시세 없음</span>
                        </TableCell>
                        <TableCell className={cn(CELL, WIDE_ONLY)} />
                        <TableCell className={CELL}>
                          <DateMark date={r.date} late={r.late} />
                        </TableCell>
                      </>
                    )}
                  </TableRow>
                  <TableRow id={id} hidden={!expanded} className="bg-muted hover:bg-muted">
                    <TableCell colSpan={6} className="p-0">
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2 p-3">
                        {GRADES.map((g) => (
                          <DetailItem key={g.key} grade={g} cell={r.grades[g.key]} />
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
        <div className="border-t px-3 py-2.5 text-sm text-muted-foreground">산지 이름을 누르면 그 산지의 모든 등급 시세를 볼 수 있습니다.</div>
      </Card>
    </section>
  );
}
