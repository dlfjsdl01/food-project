import type { Change } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

/** A change in the Korean price colours: ▲ red, ▼ blue, flat grey. */
export function ChangeText({ change, suffix, className }: { change: Change | null; suffix?: string; className?: string }) {
  if (!change) return <span className={cn("text-muted-foreground", className)}>–</span>;
  return (
    <span
      className={cn(
        "font-medium whitespace-nowrap tabular-nums",
        change.dir === "up" && "text-price-up",
        change.dir === "down" && "text-price-down",
        change.dir === "flat" && "text-muted-foreground",
        className,
      )}
    >
      {change.text}
      {suffix ? ` ${suffix}` : null}
    </span>
  );
}

/** The date a value is from; late values are marked in the warning colour. */
export function AsOf({ children, late }: { children: React.ReactNode; late?: boolean }) {
  return <span className={cn("text-[11px] whitespace-nowrap text-muted-foreground", late && "font-medium text-destructive")}>{children}</span>;
}

export function Unit({ children }: { children: React.ReactNode }) {
  return <small className="ml-0.5 text-xs font-medium text-muted-foreground">{children}</small>;
}

export function SectionHead({ title, description, children }: { title: string; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}
