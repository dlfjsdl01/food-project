import { ArrowDown01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Button } from "@/components/ui/button";
import type { AsOf, Change } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

/** A change in the Korean price colours: ▲ red, ▼ blue, flat grey. `none` says why there is no change to show. */
export function ChangeText({ change, none = "자료 없음", quiet, className }: { change: Change | null; none?: string; quiet?: boolean; className?: string }) {
  if (!change) return <span className={cn("font-normal whitespace-nowrap text-muted-foreground", className)}>{none}</span>;
  return (
    <span
      className={cn(
        "font-semibold whitespace-nowrap tabular-nums",
        change.dir === "up" && "text-price-up",
        change.dir === "down" && "text-price-down",
        (change.dir === "flat" || quiet) && "text-muted-foreground",
        quiet && "font-medium",
        className,
      )}
    >
      {change.text}
    </span>
  );
}

/** The day a value is from, shown only when it is not the reference day; amber when a newer value was due. */
export function AsOfText({ asOf, className }: { asOf: AsOf; className?: string }) {
  if (!asOf) return null;
  return <span className={cn("text-sm whitespace-nowrap", asOf.late ? "font-semibold text-warning" : "text-muted-foreground", className)}>{asOf.text}</span>;
}

/** ✓ when everything is in, ! when something is still awaited. */
export function StatusMark({ waiting }: { waiting: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("grid size-[1.375rem] shrink-0 place-items-center rounded-full text-sm leading-none font-bold", waiting ? "bg-warning text-warning-surface" : "bg-line-now/15 text-line-now")}
    >
      {waiting ? "!" : "✓"}
    </span>
  );
}

export function Chevron({ className }: { className?: string }) {
  return <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2.5} aria-hidden className={cn("size-4 transition-transform group-aria-expanded/button:rotate-180 motion-reduce:transition-none", className)} />;
}

/** Says that pressing goes somewhere else. */
export function ForwardMark({ className }: { className?: string }) {
  return <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2.5} aria-hidden className={cn("size-4 shrink-0", className)} />;
}

/** A full-width row at the foot of a card that opens and closes what is folded away. */
export function FoldButton({ open, onToggle, controls, children, className }: { open: boolean; onToggle: () => void; controls: string; children: React.ReactNode; className?: string }) {
  return (
    <Button variant="ghost" aria-expanded={open} aria-controls={controls} onClick={onToggle} className={cn("h-13 w-full rounded-none border-0 font-semibold focus-visible:ring-inset", className)}>
      {children}
      <Chevron />
    </Button>
  );
}

/** A small line of the last 30 days with a dot on the latest. */
export function Spark({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 34;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = (i: number) => 4 + (i / (values.length - 1)) * (w - 10);
  const y = (v: number) => (max === min ? h / 2 : h - 5 - ((v - min) / (max - min)) * (h - 10));
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className={className}>
      <polyline points={values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")} fill="none" className="stroke-line-prev" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r={3.5} className="fill-line-now" />
    </svg>
  );
}

export function CardNote({ children }: { children: React.ReactNode }) {
  return <p className="border-t px-4 py-3 text-sm text-muted-foreground">{children}</p>;
}

export function SectionHead({ title, description, children }: { title: string; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5">
      <div>
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}
