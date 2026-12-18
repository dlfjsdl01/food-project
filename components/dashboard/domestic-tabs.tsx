"use client";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmt, md } from "@/lib/dashboard/format";
import type { AtRow, KamisCell, KamisRow } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { AsOf, ChangeText, SectionHead } from "./marks";
import { SwipeHint } from "./swipe-hint";

const CELL = "px-3 py-2.5";
const HEAD = cn(CELL, "text-sm text-muted-foreground");

function late(date: string | null, isLate: boolean) {
  return (
    <AsOf late={isLate}>
      {date ? md(date) : "자료 없음"}
      {isLate ? " · 새 자료 없음" : ""}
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
      <SectionHead title="국내 시세" description="전국 공영도매시장에서 실제 거래된 가격(aT)과, 농산물유통정보(KAMIS)가 조사한 도매·소매 가격입니다." />
      <SwipeHint />
      <Card className="gap-0 py-0">
        <Tabs defaultValue="at" className="gap-0">
          <div className="overflow-x-auto border-b px-2">
            <TabsList variant="line" className="h-10">
              <TabsTrigger value="at" className="px-3 text-base">
                도매시장 거래가 (aT)
              </TabsTrigger>
              <TabsTrigger value="kamis" className="px-3 text-base">
                도·소매 조사 가격 (KAMIS)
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
            <div className="border-t px-3 py-2.5 text-sm text-muted-foreground">평균가는 많이 거래된 가격에 더 큰 비중을 두어 낸 평균입니다. 원산지는 경매 기록에 적힌 산지입니다.</div>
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
            <div className="border-t px-3 py-2.5 text-sm text-muted-foreground">KAMIS가 발표한 단위 그대로의 가격이고, 괄호 안은 1kg당 가격입니다.</div>
          </TabsContent>
        </Tabs>
      </Card>
    </section>
  );
}
