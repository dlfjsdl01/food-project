"use client";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmt, md } from "@/lib/dashboard/format";
import type { AtRow, KamisCell, KamisRow } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { AsOf, ChangeText, SectionHead } from "./marks";

const CELL = "px-3 py-2.5";
const HEAD = cn(CELL, "text-xs text-muted-foreground");

function late(date: string | null, isLate: boolean) {
  return (
    <AsOf late={isLate}>
      {date ? md(date) : "자료 없음"}
      {isLate ? " · 늦음" : ""}
    </AsOf>
  );
}

function kamisCell(c: KamisCell | null) {
  if (!c) return <span className="text-muted-foreground">이날 공시 없음</span>;
  return (
    <>
      {fmt(c.price)}원 / {c.unit}
      {c.krwPerKg != null ? <span className="text-muted-foreground"> ({fmt(c.krwPerKg)}원/kg)</span> : null}
    </>
  );
}

export function DomesticTabs({ at, kamis, cmpHeader }: { at: AtRow[]; kamis: KamisRow[]; cmpHeader: string }) {
  return (
    <section className="mb-7">
      <SectionHead title="국내 시세" description="전국 공영도매시장 정산 결과와 KAMIS 도·소매 조사 가격" />
      <Card className="gap-0 py-0">
        <Tabs defaultValue="at" className="gap-0">
          <div className="overflow-x-auto border-b px-2">
            <TabsList variant="line" className="h-10">
              <TabsTrigger value="at" className="px-3 text-[13px]">
                도매시장 정산 (aT)
              </TabsTrigger>
              <TabsTrigger value="kamis" className="px-3 text-[13px]">
                도·소매 가격 (KAMIS)
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="at">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={HEAD}>품목</TableHead>
                  <TableHead className={HEAD}>원산지</TableHead>
                  <TableHead className={cn(HEAD, "text-right")}>거래량</TableHead>
                  <TableHead className={cn(HEAD, "text-right")}>평균가 (원/kg)</TableHead>
                  <TableHead className={cn(HEAD, "text-right")}>최저–최고</TableHead>
                  <TableHead className={cn(HEAD, "text-right")}>{cmpHeader}</TableHead>
                  <TableHead className={HEAD}>기준일</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {at.map((r) => (
                  <TableRow key={`${r.item}|${r.origin}`} className="hover:bg-transparent">
                    <TableCell className={CELL}>{r.item}</TableCell>
                    <TableCell className={CELL}>
                      <Badge variant={r.origin === "국산" ? "secondary" : "outline"}>{r.origin}</Badge>
                    </TableCell>
                    {r.kind === "trade" ? (
                      <>
                        <TableCell className={cn(CELL, "text-right")}>{fmt(r.tons, r.tons < 1 ? 2 : 1)}톤</TableCell>
                        <TableCell className={cn(CELL, "text-right")}>{fmt(r.avg)}</TableCell>
                        <TableCell className={cn(CELL, "text-right text-muted-foreground")}>
                          {r.min != null && r.max != null ? `${fmt(r.min)}–${fmt(r.max)}` : "–"}
                        </TableCell>
                        <TableCell className={cn(CELL, "text-right")}>
                          <ChangeText change={r.change} />
                        </TableCell>
                      </>
                    ) : (
                      <TableCell colSpan={4} className={cn(CELL, "text-right text-muted-foreground")}>
                        이날 거래 없음
                      </TableCell>
                    )}
                    <TableCell className={CELL}>{late(r.date, r.late)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="border-t px-3 py-2.5 text-xs text-muted-foreground">평균가는 거래량으로 가중한 값입니다. 원산지는 경매 기록의 산지 정보로 나눴습니다.</div>
          </TabsContent>
          <TabsContent value="kamis">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={HEAD}>품목·품종</TableHead>
                  <TableHead className={cn(HEAD, "text-right")}>도매가</TableHead>
                  <TableHead className={cn(HEAD, "text-right")}>소매가</TableHead>
                  <TableHead className={cn(HEAD, "text-right")}>도매 {cmpHeader}</TableHead>
                  <TableHead className={HEAD}>기준일</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {kamis.length ? (
                  kamis.map((r) => (
                    <TableRow key={r.name} className="hover:bg-transparent">
                      <TableCell className={CELL}>{r.name}</TableCell>
                      <TableCell className={cn(CELL, "text-right")}>{kamisCell(r.wholesale)}</TableCell>
                      <TableCell className={cn(CELL, "text-right")}>{kamisCell(r.retail)}</TableCell>
                      <TableCell className={cn(CELL, "text-right")}>
                        <ChangeText change={r.change} />
                      </TableCell>
                      <TableCell className={CELL}>{late(r.date, r.late)}</TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={5} className={cn(CELL, "text-center text-muted-foreground")}>
                      최근 45일 동안 받은 KAMIS 공시가 없습니다.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <div className="border-t px-3 py-2.5 text-xs text-muted-foreground">KAMIS가 원래 단위로 공시한 값이고, 괄호 안은 kg당 값입니다.</div>
          </TabsContent>
        </Tabs>
      </Card>
    </section>
  );
}
