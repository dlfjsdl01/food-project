import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { InsightView } from "@/lib/dashboard/model";

/** What changed and what it means, before any table. Absent when no text was made for the day. */
export function InsightCard({ insight }: { insight: InsightView | null }) {
  if (!insight) return null;
  const explained = insight.points.some((p) => p.meaning);
  return (
    <section aria-labelledby="insight-title" className="mb-5">
      <Card size="sm">
        <CardHeader>
          <h2 id="insight-title" className="text-sm font-medium text-muted-foreground">
            시세 풀이
          </h2>
          <CardTitle className="text-xl leading-snug font-semibold text-balance break-keep">{insight.headline}</CardTitle>
        </CardHeader>
        {insight.points.length ? (
          <CardContent>
            <ul className={explained ? "grid gap-4 min-[761px]:grid-cols-2" : "grid gap-1.5"}>
              {insight.points.map((p) => (
                <li key={p.change} className="text-base leading-relaxed break-keep">
                  {p.meaning ? (
                    <dl className="grid gap-2">
                      <div>
                        <dt className="text-sm font-medium text-muted-foreground">무엇이 바뀌었나</dt>
                        <dd>{p.change}</dd>
                      </div>
                      <div>
                        <dt className="text-sm font-medium text-muted-foreground">무슨 뜻인가</dt>
                        <dd>{p.meaning}</dd>
                      </div>
                    </dl>
                  ) : (
                    p.change
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        ) : null}
        <CardFooter className="text-sm text-muted-foreground">
          {insight.byAi ? "AI가 정리한 글입니다 · " : null}
          {insight.asOf}
        </CardFooter>
      </Card>
    </section>
  );
}
