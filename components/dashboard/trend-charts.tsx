"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { ExplainedHead } from "@/components/ask/explained-head";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableHeader } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Explanation } from "@/lib/ask/explain";
import { type Plot, type PlotPoint, axisTicks, dateLabels, plotOf, pointName, runs } from "@/lib/dashboard/chart";
import { fmt } from "@/lib/dashboard/format";
import { type ChartSeries, moved } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { Cell, Head, Row } from "./data-table";
import { ChangeText, Chevron } from "./marks";
import { Section } from "./section-nav";

const PERIODS = [
  { key: "90", label: "3개월" },
  { key: "365", label: "1년" },
  { key: "1095", label: "3년" },
] as const;

const H = 216;
const PAD = { left: 54, right: 10, top: 12, bottom: 28 };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** The picked point in numbers: value, the same time last year, and the change between them. */
function Readout({ name, point }: { name: string; point: PlotPoint }) {
  return (
    <div className="min-h-[3.75rem] tabular-nums">
      <p className="flex flex-wrap items-baseline gap-x-2.5">
        <b className="text-xl font-bold">{fmt(point.value)}원</b>
        {point.lastYear != null ? <span className="text-sm text-muted-foreground">1년 전 {fmt(point.lastYear)}원</span> : null}
      </p>
      <p className="text-sm text-muted-foreground">
        {name} · 1kg · <ChangeText change={moved(point.value, point.lastYear)} none="1년 전 자료 없음" />
      </p>
    </div>
  );
}

function Lines({ series, plot, picked, onPick }: { series: ChartSeries; plot: Plot; picked: number | null; onPick: (i: number | null) => void }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const { points, previous, from, to } = plot;
  const values = [...points, ...previous].map((p) => p.value);
  const ticks = axisTicks(Math.min(...values), Math.max(...values));
  const x = (at: number) => PAD.left + ((Math.max(at, from) - from) / (to - from || 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - ticks[0]) / (ticks.at(-1)! - ticks[0])) * (H - PAD.top - PAD.bottom);
  // a lone point gets a zero-length line, which the round cap draws as a dot
  const path = (ps: { at: number; value: number }[]) =>
    runs(ps, series.monthly)
      .map((run) => run.map((p, i) => `${i ? "L" : "M"}${x(p.at).toFixed(1)},${y(p.value).toFixed(1)}`).join("") + (run.length > 1 ? "" : "h0"))
      .join("");
  const index = picked ?? points.length - 1;
  const p = points[index];
  const pick = (i: number) => onPick(Math.max(0, Math.min(points.length - 1, i)));
  const pointAt = (e: React.PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    points.forEach((q, i) => {
      if (Math.abs(x(q.at) - px) < Math.abs(x(points[best].at) - px)) best = i;
    });
    pick(best);
  };
  const keys: Record<string, () => void> = {
    ArrowLeft: () => pick(index - 1),
    ArrowDown: () => pick(index - 1),
    ArrowRight: () => pick(index + 1),
    ArrowUp: () => pick(index + 1),
    Home: () => pick(0),
    End: () => pick(points.length - 1),
    Escape: () => onPick(null),
  };
  return (
    <div ref={ref}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        height={H}
        className="block w-full cursor-crosshair touch-pan-y rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        role="slider"
        tabIndex={0}
        aria-label={`${series.title} 추이. 왼쪽, 오른쪽 화살표로 값을 볼 수 있습니다`}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={index}
        aria-valuetext={`${pointName(plot, series.monthly, p.date)} ${fmt(p.value)}원${p.lastYear != null ? `, 1년 전 ${fmt(p.lastYear)}원` : ""}`}
        onPointerMove={pointAt}
        onPointerDown={pointAt}
        // a finger lifts as soon as it taps, so only a mouse leaving clears the choice
        onPointerLeave={(e) => e.pointerType === "mouse" && onPick(null)}
        onBlur={() => onPick(null)}
        onKeyDown={(e) => {
          if (!keys[e.key]) return;
          e.preventDefault();
          keys[e.key]();
        }}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="stroke-border" />
            <text x={PAD.left - 8} y={y(v) + 5} textAnchor="end" className="fill-muted-foreground text-sm tabular-nums">
              {fmt(v)}
            </text>
          </g>
        ))}
        {dateLabels(plot, series.monthly, W < 440).map((l) => {
          const px = x(l.at);
          const anchor = px < PAD.left + 24 ? "start" : px > W - PAD.right - 24 ? "end" : "middle";
          return (
            <text key={l.at} x={anchor === "start" ? PAD.left : anchor === "end" ? W - PAD.right : px} y={H - 6} textAnchor={anchor} className="fill-muted-foreground text-sm">
              {l.text}
            </text>
          );
        })}
        {previous.length ? <path d={path(previous)} fill="none" className="stroke-line-prev" strokeWidth={2} strokeDasharray="5 5" strokeLinejoin="round" /> : null}
        <path d={path(points)} fill="none" className="stroke-line-now" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {picked != null ? <line x1={x(p.at)} x2={x(p.at)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-muted-foreground" /> : null}
        {picked != null && previous.length && p.lastYear != null ? <circle r={4.5} cx={x(p.at)} cy={y(p.lastYear)} className="fill-line-prev stroke-card" strokeWidth={2} /> : null}
        <circle r={5.5} cx={x(p.at)} cy={y(p.value)} className="fill-line-now stroke-card" strokeWidth={2} />
      </svg>
    </div>
  );
}

function Chart({ series, days, className }: { series: ChartSeries; days: number; className?: string }) {
  const plot = useMemo(() => plotOf(series, days), [series, days]);
  const [picked, setPicked] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const index = plot && picked != null && picked < plot.points.length ? picked : null;
  const name = (date: string) => pointName(plot!, series.monthly, date);
  const broken = !!plot && [plot.points, plot.previous].some((ps) => runs(ps, series.monthly).length > 1);
  return (
    <Card className={cn("min-w-0 gap-0 pt-3.5 pr-3 pb-2.5 pl-4 text-base", className)}>
      <h3 className="font-bold">{series.title}</h3>
      {plot ? (
        <>
          <Readout name={name(plot.points[index ?? plot.points.length - 1].date)} point={plot.points[index ?? plot.points.length - 1]} />
          <Lines series={series} plot={plot} picked={index} onPick={setPicked} />
          <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
            <span>
              <i aria-hidden className="mr-1.5 inline-block w-5.5 border-t-3 border-line-now align-middle" />
              최근
            </span>
            {plot.previous.length ? (
              <span>
                <i aria-hidden className="mr-1.5 inline-block w-5.5 border-t-3 border-dashed border-line-prev align-middle" />
                1년 전 같은 때
              </span>
            ) : null}
            {plot.startsAt ? <span>{name(plot.startsAt)}부터 모은 기록입니다</span> : null}
            {broken ? <span>선이 끊긴 곳은 자료가 없는 기간입니다</span> : null}
          </p>
          <Button variant="ghost" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="mt-auto justify-start self-start px-0 font-semibold hover:bg-transparent aria-expanded:bg-transparent">
            숫자로 보기
            <Chevron />
          </Button>
          <div id={id} hidden={!open} role="region" tabIndex={0} aria-label={`${series.title} 숫자`} className="mb-1.5 max-h-65 overflow-y-auto rounded-lg border outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
            <Table>
              <TableHeader>
                <Row>
                  <Head>{series.monthly ? "월" : "날짜"}</Head>
                  <Head>원/kg</Head>
                  <Head>1년 전</Head>
                </Row>
              </TableHeader>
              <TableBody className="tabular-nums">
                {open
                  ? [...plot.points].reverse().map((p) => (
                      <Row key={p.date}>
                        <Cell>{name(p.date)}</Cell>
                        <Cell>{fmt(p.value)}</Cell>
                        <Cell>{p.lastYear == null ? "자료 없음" : fmt(p.lastYear)}</Cell>
                      </Row>
                    ))
                  : null}
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">이 기간의 기록이 없습니다.</p>
      )}
    </Card>
  );
}

export function TrendCharts({ charts, explanation }: { charts: ChartSeries[]; explanation: Explanation[] }) {
  const [period, setPeriod] = useState<string>("365");
  const [shown, setShown] = useState(charts[0]?.short);
  return (
    <Section id="trend">
      <ExplainedHead section="trend" explanation={explanation} title="가격 추이" description="그래프를 손가락이나 마우스로 짚으면 그때의 값이 나옵니다.">
        <Tabs value={period} onValueChange={(v) => setPeriod(String(v))}>
          <TabsList aria-label="기간">
            {PERIODS.map((p) => (
              <TabsTrigger key={p.key} value={p.key} className="px-4 data-active:font-bold">
                {p.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </ExplainedHead>
      {/* a phone shows one chart at a time */}
      <Tabs value={shown} onValueChange={(v) => setShown(String(v))} className="mb-3 sm:hidden">
        <TabsList aria-label="그래프 고르기" className="w-full">
          {charts.map((c) => (
            <TabsTrigger key={c.short} value={c.short} className="px-1.5 data-active:font-bold">
              {c.short}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="grid gap-3 pc:grid-cols-3">
        {charts.map((c) => (
          <Chart key={c.title} series={c} days={Number(period)} className={c.short === shown ? undefined : "max-sm:hidden"} />
        ))}
      </div>
    </Section>
  );
}
