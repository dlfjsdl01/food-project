"use client";

import { useId, useOptimistic, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CMP, type CmpKey, DEFAULT_CMP, type Freshness, type Kpi, type KpiGroup, type LateNotice } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { AsOfText, ChangeText, Chevron, Spark, StatusMark } from "./marks";
import { JumpLink } from "./section-nav";
import { type DashboardQuery, useDashboardUrl } from "./use-dashboard-url";

/** Only for a daily source that has owed two weekdays or more; shorter waits are in the status line. */
export function LateAlert({ alerts }: { alerts: LateNotice[] }) {
  if (!alerts.length) return null;
  return (
    <Alert role="status" className="gap-2.5 rounded-2xl border-warning-border bg-warning-surface text-base">
      {alerts.map((a) => (
        <div key={a.title} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2.5">
          <StatusMark waiting />
          <div>
            <AlertTitle className="font-bold">{a.title}</AlertTitle>
            <AlertDescription className="text-base text-foreground">{a.text}</AlertDescription>
          </div>
        </div>
      ))}
    </Alert>
  );
}

/** One line on whether every source is in; opens to the day each source's values are from. */
export function FreshnessSummary({ items, className }: { items: Freshness[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const waiting = items.filter((f) => f.late).length;
  return (
    <Card className={cn("gap-0 py-0 text-base", waiting > 0 && "bg-warning-surface ring-warning-border", className)}>
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="h-auto min-h-13 w-full justify-start gap-2.5 rounded-none border-0 py-2 text-left font-semibold whitespace-normal hover:bg-foreground/5 focus-visible:ring-inset aria-expanded:bg-transparent"
      >
        <StatusMark waiting={waiting > 0} />
        {waiting ? `자료 ${items.length}가지 가운데 ${waiting}가지는 새 자료를 기다리고 있습니다` : `자료 ${items.length}가지가 모두 들어왔습니다`}
        <Chevron className="ml-auto" />
      </Button>
      <ul id={id} hidden={!open} className="space-y-2.5 px-4 pt-1 pb-3">
        {items.map((f) => (
          <li key={f.label} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2">
            <StatusMark waiting={f.late} />
            <div>
              <p className="font-semibold">{f.label}</p>
              <p className={cn("text-sm", f.late ? "font-semibold text-warning" : "text-muted-foreground")}>{f.value}</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function CompareTabs({ cmp, query }: { cmp: CmpKey; query: DashboardQuery }) {
  const { go, pending } = useDashboardUrl(query);
  const [chosen, choose] = useOptimistic(cmp);
  return (
    <div className="flex items-center gap-3">
      <span className="font-semibold max-sm:hidden">비교</span>
      <Tabs value={chosen} onValueChange={(v) => go({ cmp: v === DEFAULT_CMP ? undefined : String(v) }, () => choose(v as CmpKey))} className="max-sm:w-full">
        <TabsList aria-label="비교 기준" aria-busy={pending} className="max-sm:w-full">
          {(Object.keys(CMP) as CmpKey[]).map((k) => (
            <TabsTrigger key={k} value={k} className="px-1 data-active:font-bold sm:px-5">
              {CMP[k].than}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </div>
  );
}

function KpiItem({ kpi, noBaseline }: { kpi: Kpi; noBaseline: string }) {
  return (
    <JumpLink
      to={kpi.section}
      className="grid min-h-18 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 px-4 py-2.5 outline-none not-first:border-t hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset pc:relative pc:grid-cols-1 pc:content-start pc:gap-y-0.5 pc:rounded-2xl pc:border! pc:bg-card pc:px-4.5 pc:py-3.5 pc:hover:border-ring!"
    >
      <span>
        <span className="block leading-snug font-semibold">{kpi.name}</span>
        <span className="block text-sm text-muted-foreground">{kpi.sub}</span>
        <AsOfText asOf={kpi.asOf} className="block" />
      </span>
      <span className="text-right pc:text-left">
        {kpi.value ? (
          <>
            <span className="block text-2xl font-bold tracking-tight whitespace-nowrap tabular-nums pc:text-3xl">
              {kpi.value}
              <span className="ml-0.5 text-sm font-medium tracking-normal text-muted-foreground">{kpi.unit}</span>
            </span>
            <ChangeText change={kpi.change} none={noBaseline} />
          </>
        ) : (
          <span className="text-muted-foreground">자료 없음</span>
        )}
      </span>
      <Spark values={kpi.spark} className="absolute right-4.5 bottom-4.5 max-pc:hidden" />
    </JumpLink>
  );
}

export function KpiGroupCard({ group, className }: { group: KpiGroup; className?: string }) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-2 px-0.5 pt-3 pb-2">
        <h2 className="font-bold">{group.title}</h2>
        <p className="text-sm text-muted-foreground">{group.basis}</p>
      </div>
      <Card className={cn("gap-0 py-0 text-base pc:grid pc:gap-3 pc:overflow-visible pc:rounded-none pc:bg-transparent pc:ring-0", className)}>
        {group.kpis.map((k) => (
          <KpiItem key={k.name} kpi={k} noBaseline={group.noBaseline} />
        ))}
      </Card>
    </section>
  );
}
