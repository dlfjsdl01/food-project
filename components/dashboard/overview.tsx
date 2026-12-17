import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import type { Freshness, Kpi, SupplyView } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { AsOf, ChangeText, SectionHead, Unit } from "./marks";

export function LateAlert({ alerts }: { alerts: string[] }) {
  if (!alerts.length) return null;
  return (
    <Alert role="status" className="mb-4 border-destructive/35">
      <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="text-destructive!" aria-hidden />
      <AlertTitle className="font-semibold">일부 자료가 아직 들어오지 않았습니다</AlertTitle>
      <AlertDescription className="text-[13px]">{alerts.join(" ")}</AlertDescription>
    </Alert>
  );
}

export function FreshnessLine({ items }: { items: Freshness[] }) {
  return (
    <ul aria-label="자료 기준일" className="mb-5 flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs text-muted-foreground">
      {items.map((f) => (
        <li key={f.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn("size-1.5 rounded-full bg-chart-2", f.late && "bg-destructive")} />
          {f.label} <b className={cn("font-medium text-foreground", f.late && "text-destructive")}>{f.value}</b>
        </li>
      ))}
    </ul>
  );
}

export function KpiGrid({ kpis }: { kpis: Kpi[] }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 min-[761px]:grid-cols-3 min-[1001px]:grid-cols-6">
      {kpis.map((k) => (
        <Card key={k.label} size="sm" className="min-w-0 gap-1.5 px-3.5 py-3.5 sm:gap-1.5">
          <div className="text-xs leading-snug text-muted-foreground">{k.label}</div>
          <div className="text-[17px] font-semibold tracking-tight whitespace-nowrap tabular-nums sm:text-xl">
            {k.value ?? <span className="text-muted-foreground">–</span>}
            {k.value ? <Unit>{k.unit}</Unit> : null}
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">{k.sub}</div>
          <div className="mt-auto flex flex-wrap items-baseline justify-between gap-1.5 text-xs">
            <ChangeText change={k.change} />
            <AsOf late={k.late}>{k.asOf}</AsOf>
          </div>
        </Card>
      ))}
    </div>
  );
}

export function SupplyCard({ supply }: { supply: SupplyView | null }) {
  return (
    <Card className="gap-0 py-0">
      {supply ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <h3 className="text-sm font-semibold">{supply.meeting} 발표</h3>
            <AsOf>
              발표 {supply.publishedOn} · 입력 {supply.enteredOn}
            </AsOf>
          </div>
          <div className="grid grid-cols-2 min-[481px]:grid-cols-3 min-[1001px]:grid-cols-5">
            {supply.cells.map((c, i) => (
              <div
                key={c.label}
                className={cn(
                  "border-border px-4 py-3.5",
                  // borders between cells for 2, 3 and 5 columns
                  "max-[480px]:[&:nth-child(n+3)]:border-t max-[480px]:[&:nth-child(odd)]:border-r",
                  "min-[481px]:max-[1000px]:[&:nth-child(n+4)]:border-t min-[481px]:max-[1000px]:[&:not(:nth-child(3n))]:border-r",
                  "min-[1001px]:[&:not(:last-child)]:border-r",
                )}
                data-index={i}
              >
                <div className="text-xs leading-snug text-muted-foreground">{c.label}</div>
                <div className="text-lg font-semibold tracking-tight whitespace-nowrap tabular-nums">
                  {c.value ?? <span className="text-muted-foreground">–</span>}
                  {c.value ? <Unit>{c.unit}</Unit> : null}
                </div>
                {c.change !== undefined && c.change ? (
                  <div className="text-xs">
                    <ChangeText change={c.change} suffix={c.sub ?? undefined} />
                  </div>
                ) : c.sub ? (
                  <div className="text-xs text-muted-foreground tabular-nums">{c.sub}</div>
                ) : null}
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">아직 입력한 중국 수급표가 없습니다.</p>
      )}
    </Card>
  );
}

export { SectionHead };
