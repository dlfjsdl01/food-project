import { Card } from "@/components/ui/card";
import type { Why } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { ChangeText } from "./marks";

/** Splits a change in 원 into the price abroad and the exchange rate. `row` lays the three out side by side on a PC. */
export function ChangeReason({ why, basis, row }: { why: Why; basis?: string; row?: boolean }) {
  return (
    <Card className="gap-0 px-4 py-3.5 text-base">
      <h3 className="font-bold">
        {why.title}
        {basis ? <span className="ml-2 text-sm font-normal whitespace-nowrap text-muted-foreground">{basis}</span> : null}
      </h3>
      <p className="mt-0.5">
        {/* "2.6%만" stays on one line */}
        {why.text.split(/([\d.,]+%만?)/).map((s, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{s}</span> : s))}
      </p>
      <dl className={cn("mt-2 grid gap-0.5", row && "pc:flex pc:gap-9")}>
        {why.parts.map((p, i) => (
          <div
            key={p.label}
            className={cn(
              "flex items-baseline justify-between gap-3 py-1",
              i === why.parts.length - 1 && "mt-0.5 border-t pt-2 font-bold",
              row && "pc:mt-0 pc:justify-start pc:gap-2.5 pc:border-t-0 pc:pt-1",
            )}
          >
            <dt>{p.label}</dt>
            <dd>
              <ChangeText change={p.change} className="text-lg" />
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
