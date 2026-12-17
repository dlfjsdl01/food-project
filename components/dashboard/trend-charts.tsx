"use client";

import { useEffect, useRef, useState } from "react";

import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmt } from "@/lib/dashboard/format";
import type { ChartSeries } from "@/lib/dashboard/model";

import { SectionHead } from "./marks";

const PERIODS = [
  { key: "90", label: "3개월", days: 90 },
  { key: "365", label: "1년", days: 365 },
  { key: "1095", label: "3년", days: 1095 },
] as const;

const DAY = 86_400_000;
const t = (d: string) => Date.parse(`${d}T00:00:00Z`);

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(300);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function xLabels(start: number, end: number, days: number) {
  const labels: { at: number; text: string }[] = [];
  const s = new Date(start);
  // first day of each month (3 months), quarter (1 year) or year (3 years) inside the range
  const step = days <= 90 ? 1 : days <= 365 ? 3 : 12;
  let y = s.getUTCFullYear();
  let m = s.getUTCMonth() + 1;
  while (true) {
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    const at = Date.UTC(y, m - 1, 1);
    if (at > end) break;
    if ((m - 1) % step !== 0) continue;
    labels.push({ at, text: days > 365 ? `${y}` : m === 1 || labels.length === 0 ? `${y}.${m}` : `${m}월` });
  }
  return labels;
}

function Chart({ series, end, days }: { series: ChartSeries; end: string; days: number }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = 140;
  const L = 40;
  const R = 6;
  const T = 6;
  const B = 18;
  const endT = t(end);
  const startT = endT - days * DAY;
  const cur = series.points.filter((p) => t(p.date) >= startT && t(p.date) <= endT);
  // last year's same period, moved forward a year so it lines up
  const prev = series.points
    .filter((p) => t(p.date) >= startT - 365 * DAY && t(p.date) <= endT - 365 * DAY)
    .map((p) => ({ ...p, at: t(p.date) + 365 * DAY }));
  const last = cur.at(-1);

  const all = [...cur.map((p) => p.value), ...prev.map((p) => p.value)];
  const min = Math.min(...all) * 0.98;
  const max = Math.max(...all) * 1.02;
  const x = (at: number) => L + ((at - startT) / (endT - startT)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - min) / (max - min || 1)) * (H - T - B);
  const path = (pts: { at: number; value: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.at).toFixed(1)},${y(p.value).toFixed(1)}`).join("");

  return (
    <Card size="sm" className="gap-0 px-3.5 pt-3.5 pb-2.5">
      <h3 className="text-[13px] font-semibold">{series.title}</h3>
      <div className="mt-0.5 mb-2 flex justify-between gap-2 text-xs text-muted-foreground">
        <span>{series.unit}</span>
        {last ? <b className="font-semibold text-foreground tabular-nums">{fmt(last.value)}</b> : null}
      </div>
      <div ref={ref}>
        {cur.length ? (
          <svg width={W} height={H} role="img" aria-label={`${series.title} 추이`} className="block">
            {[min, (min + max) / 2, max].map((v) => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-border" />
                <text x={L - 4} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">
                  {fmt(v)}
                </text>
              </g>
            ))}
            {xLabels(startT, endT, days).map((l) => (
              <text key={l.at} x={x(l.at)} y={H - 4} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                {l.text}
              </text>
            ))}
            {prev.length > 1 ? <path d={path(prev)} fill="none" className="stroke-chart-2" strokeWidth={1.25} strokeDasharray="4 3" /> : null}
            {cur.length > 1 ? <path d={path(cur.map((p) => ({ ...p, at: t(p.date) })))} fill="none" className="stroke-foreground" strokeWidth={1.75} /> : null}
            {last ? <circle r={3} cx={x(t(last.date))} cy={y(last.value)} className="fill-foreground" /> : null}
          </svg>
        ) : (
          <div className="flex h-[140px] items-center justify-center text-xs text-muted-foreground">이 기간의 기록이 없습니다</div>
        )}
      </div>
      <div className="mt-1.5 flex gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <i aria-hidden className="inline-block w-3.5 border-t-2 border-foreground" />
          최근
        </span>
        <span className="inline-flex items-center gap-1">
          <i aria-hidden className="inline-block w-3.5 border-t-2 border-dashed border-chart-2" />1년 전
        </span>
      </div>
    </Card>
  );
}

export function TrendCharts({ charts, end }: { charts: ChartSeries[]; end: string }) {
  const [period, setPeriod] = useState<string>("365");
  const days = PERIODS.find((p) => p.key === period)!.days;
  return (
    <section className="mb-7">
      <SectionHead title="가격 추이" description="점선은 1년 전 같은 기간입니다">
        <Tabs value={period} onValueChange={(v) => setPeriod(String(v))}>
          <TabsList aria-label="기간">
            {PERIODS.map((p) => (
              <TabsTrigger key={p.key} value={p.key} className="text-xs">
                {p.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </SectionHead>
      <div className="grid grid-cols-1 gap-3 min-[761px]:grid-cols-3">
        {charts.map((c) => (
          <Chart key={c.title} series={c} end={end} days={days} />
        ))}
      </div>
    </section>
  );
}
