import { TableCell, TableHead, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

// The morning screen's tables: the first column is the item, the rest are figures on the right.
// Cells are tight enough that item, value and change fit a 360px phone without sideways scrolling.

/** Columns only a PC has room for. */
export const PC_ONLY = "max-pc:hidden";
/** The last column a phone shows, when PC_ONLY columns follow it. */
export const PHONE_LAST = "max-pc:pr-4";
const EDGES = "px-1.5 first:pl-4 last:pr-4 pc:px-3.5 pc:first:pl-4 pc:last:pr-4";

export function Head({ className, ...props }: React.ComponentProps<typeof TableHead>) {
  return <TableHead className={cn("h-auto py-2.5 text-right align-bottom text-sm text-muted-foreground first:text-left", EDGES, className)} {...props} />;
}

export function Row({ className, ...props }: React.ComponentProps<typeof TableRow>) {
  return <TableRow className={cn("hover:bg-transparent", className)} {...props} />;
}

export function Cell({ className, ...props }: React.ComponentProps<typeof TableCell>) {
  return <TableCell className={cn("py-2.5 text-right leading-snug first:text-left first:whitespace-normal pc:py-2", EDGES, className)} {...props} />;
}

/** One sentence across the table when there is nothing to list. */
export function EmptyRow({ children }: { children: React.ReactNode }) {
  return (
    <Row>
      <Cell colSpan={6} className="text-muted-foreground">
        {children}
      </Cell>
    </Row>
  );
}

/** The main figure of a row. */
export function Figure({ children, quiet }: { children: React.ReactNode; quiet?: boolean }) {
  return <span className={cn("text-lg font-bold", quiet && "font-medium text-muted-foreground")}>{children}</span>;
}

/** The second line of a cell. */
export function Second({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("block text-sm font-normal text-muted-foreground", className)}>{children}</span>;
}
