import type { Story } from "@/lib/supply-news/model";

export function StorySummary({ story }: { story: Story }) {
  if (story.country === "한국") return null;
  const ready = story.summary_status === "ready" || story.summary_status === "edited";
  const isVN = story.feed === "vietnam";
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2 border-t pt-3 text-sm [overflow-wrap:anywhere]">
      {story.translated_title && <p className="text-muted-foreground" lang={isVN ? "vi" : undefined}>원제 · {story.title}</p>}
      {ready && story.summary_lines?.length === 3 ? (
        <>
          <p className="font-semibold text-line-now">{story.summary_status === "edited" ? "관리자 검토" : "AI 번역·요약"} · 기사 핵심</p>
          <ul className="grid grid-cols-1 list-disc gap-1.5 pl-5 text-base">
            {story.summary_lines.map((line, index) => <li key={index}>{line}</li>)}
          </ul>
          {!!story.numeric_facts?.length && <p className="rounded-md bg-muted/55 px-3 py-2 tabular-nums">
            <strong>기사 속 수치</strong>　{story.numeric_facts.join(" · ")}
          </p>}
          {story.market_impact && <p><strong>시장 영향 추정</strong>　{story.market_impact}</p>}
          {story.translated_excerpt && <details>
            <summary className="min-h-11 cursor-pointer content-center font-semibold text-line-now">핵심 단락 한글 번역</summary>
            <p className="pb-2 text-base leading-relaxed">{story.translated_excerpt}</p>
          </details>}
          {isVN && <p className="text-muted-foreground">출처 · www.lyson.quangngai.gov.vn</p>}
        </>
      ) : (
        <p className="text-muted-foreground">
          {story.summary_status === "retry" ? "번역·요약 재시도 예정" :
           story.summary_status === "review" ? "자동 요약 보류 · 관리자 검토 필요" :
           story.summary_status === "waiting" && (story.feed || !/[가-힣]/.test(story.title)) ? "번역 대기 중" :
           "제목과 원문 링크만 제공하는 자료입니다."}
        </p>
      )}
    </div>
  );
}
