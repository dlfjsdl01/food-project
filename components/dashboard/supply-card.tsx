import Link from "next/link";

import { ExplainedHead } from "@/components/ask/explained-head";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Explanation } from "@/lib/ask/explain";
import type { SupplyView } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

import { ChangeText } from "./marks";
import { Section } from "./section-nav";

export function SupplySection({ supply, explanation }: { supply: SupplyView | null; explanation: Explanation[] }) {
  return (
    <Section id="supply">
      <ExplainedHead section="supply" explanation={explanation} title="중국 마늘 수급" description={supply ? `중국 농업농촌부 ${supply.meeting} 발표${supply.forecast ? ` · ${supply.forecast}` : ""}` : "중국 농업농촌부 마늘 수급표"}>
        <Link href="/supply" className={cn(buttonVariants({ variant: "outline" }), "bg-card font-semibold")}>
          발표 목록·고치기
        </Link>
      </ExplainedHead>
      <Card className="gap-0 py-0 text-base">
        {supply ? (
          <dl className="pc:grid pc:grid-cols-5">
            {supply.cells.map((c) => (
              <div
                key={c.label}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-4 py-2.5 not-first:border-t pc:grid-cols-1 pc:content-start pc:not-first:border-t-0 pc:not-first:border-l"
              >
                <dt>{c.label}</dt>
                <dd className="row-span-2 text-lg font-bold whitespace-nowrap tabular-nums pc:row-span-1">
                  {c.value ? (
                    <>
                      {c.value}
                      <span className="ml-0.5 text-sm font-medium text-muted-foreground">{c.unit}</span>
                    </>
                  ) : (
                    <span className="text-base font-normal text-muted-foreground">자료 없음</span>
                  )}
                </dd>
                {c.sub ? (
                  <dd className="text-sm text-muted-foreground tabular-nums">
                    {c.change ? (
                      <>
                        {c.sub} <ChangeText change={c.change} />
                      </>
                    ) : (
                      c.sub
                    )}
                  </dd>
                ) : null}
              </div>
            ))}
          </dl>
        ) : (
          <p className="px-4 py-6 text-center text-muted-foreground">아직 중국 수급표 자료가 없습니다.</p>
        )}
      </Card>
    </Section>
  );
}
