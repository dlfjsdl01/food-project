import Link from "next/link";
import { Card } from "@/components/ui/card";
import { dataStatus, type Group, weekStart } from "@/lib/supply-news/model";
import type { MorningNews } from "@/lib/supply-news/read";
import { todayKst } from "@/lib/supply-news/model";

export function SourceLinks({ group }: { group: Group }) {
  return (
    <div className="flex min-w-0 max-w-full flex-wrap gap-x-4 [overflow-wrap:anywhere]">
      {group.links.map((story, i) => (
        <a
          key={story.id}
          className="inline-flex min-h-11 max-w-full min-w-0 items-center text-sm font-medium text-line-now underline underline-offset-4"
          href={story.canonical_url}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          aria-label={story.source + " 원문 새 창에서 열기 · " + story.title}
        >
          {story.source}
          {group.links.filter((x) => x.source === story.source).length > 1 ? " " + (i + 1) : ""} ↗
        </a>
      ))}
    </div>
  );
}

export function OverseasBrief({ news }: { news: NonNullable<MorningNews> }) {
  const { overseas: b, date } = news;
  return (
    <section aria-label="해외 마늘 시장 브리핑" className="grid min-w-0 grid-cols-1 gap-2 rounded-lg border border-line-now/25 bg-line-now/5 p-4 [overflow-wrap:anywhere]">
      <h3 className="text-lg font-bold">{date === todayKst() ? "오늘의" : date} 해외 마늘 시장 브리핑</h3>
      <p className="text-sm text-muted-foreground">{date} 기준 · 당일 기사 {b.today}건 · 최근 7일 {b.count}건</p>
      {!b.count && <p>최근 7일간 새로 발표된 해외 소식이 없습니다.</p>}
      {b.stories.map(g => (
        <article className="grid min-w-0 grid-cols-1 gap-1 border-t pt-2" key={g.lead.id}>
          <strong>{g.lead.country} · {g.lead.category} · {g.lead.stage}</strong>
          <p>{g.lead.summary_lines?.[0] ?? g.name}</p>
          {g.lead.market_impact && <p className="text-sm">시장 영향 추정 · {g.lead.market_impact}</p>}
          <div className="flex flex-wrap items-center gap-x-3 text-sm">
            {g.lead.published_at}<SourceLinks group={g} />
          </div>
        </article>
      ))}
      {b.quotes.length > 0 && (
        <div className="border-t pt-2">
          <p className="font-semibold">중국 일반 혼급 · 위안/500g</p>
          <p className="text-sm text-muted-foreground">{b.quotes[0].date} 산지 시세 · 최대 3곳</p>
          {b.moves && <p className="mt-1 text-sm">직전 관측과 비교한 중간값 · {b.moves}</p>}
          {b.quotes.map(q => <a key={q.market} href={q.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
            className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 text-sm underline-offset-4 hover:underline">
            <span>{q.market} {q.type}
              {q.change != null && <span className="block text-muted-foreground">{q.since?.slice(5)} 대비 {q.change > 0 ? "+" : ""}{q.change}%</span>}
            </span><strong className="text-line-now tabular-nums">{q.price} ↗</strong>
          </a>)}
        </div>
      )}
      {!b.count && !b.quotes.length && <p className="text-sm">같은 기간에 확인된 산지 시세가 없습니다.</p>}
      {b.count > 0 && <p className="text-sm text-muted-foreground">국가별 주요 소식 {b.stories.length}건 · 기사별 요약과 원문을 토대로 구성</p>}
    </section>
  );
}

export function Digests({ news }: { news: NonNullable<MorningNews> }) {
  return (
    <div className="min-w-0 divide-y rounded-lg bg-muted/55 px-3 [overflow-wrap:anywhere]">
      {[news.daily, news.weekly].map((brief, i) => (
        <details key={i} open={i === 1 || undefined} className="py-1">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">{i ? "최근 7일" : "하루"} · {brief.title}</summary>
          <div className="grid min-w-0 grid-cols-1 gap-2 pb-3 text-sm">
            <p className="text-muted-foreground">
              {i ? weekStart(news.date) + " ~ " : ""}
              {news.date} · {brief.ai ? "AI가 주제 선정 · 수치 자동 집계" : "자동 집계"}
            </p>
            {brief.lines.map((line, j) => <p key={j}>{line}</p>)}
            {news.limited && <p>최근 원문 500개 기준</p>}
          </div>
        </details>
      ))}
    </div>
  );
}

export function PeriodSummary({ news, className }: { news: MorningNews; className: string }) {
  return (
    <Card className={"gap-2 px-4 py-3 text-base " + className}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">마늘 뉴스</h2>
        <Link
          className="inline-flex min-h-11 items-center text-sm font-semibold text-line-now"
          href={news ? "/news?to=" + news.date : "/news"}
        >
          전체보기 ›
        </Link>
      </div>
      {news
        ? (
          <>
            <p className="text-sm text-muted-foreground">
              {news.date}까지 · {news.statusError ? "수집 상태 확인 불가" : dataStatus(news.states, news.groups.length)}
            </p>
            <OverseasBrief news={news} />
            <Digests news={news} />
            {news.groups.slice(0, 3).map((g) => (
              <article className="border-t pt-3" key={g.lead.id}>
                <p className="mb-1 text-sm text-muted-foreground">{g.lead.published_at} · {g.lead.country} · {g.lead.category} · {g.lead.stage}</p>
                <h3 className="font-semibold break-words">{g.name}</h3>
                <SourceLinks group={g} />
              </article>
            ))}
          </>
        )
        : <p>마늘 뉴스를 일시적으로 불러올 수 없습니다.</p>}
    </Card>
  );
}
