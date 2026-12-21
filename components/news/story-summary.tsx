import type { Story } from "@/lib/supply-news/model";

function pendingMessage(story: Story) {
  if (story.summary_status === "retry") return "번역·요약을 다시 시도할 예정입니다.";
  if (story.summary_status === "review") return "자동 요약을 보류했습니다. 관리자 검토가 필요합니다.";
  if (story.summary_status === "waiting" && (story.feed === "vietnam" || !/[가-힣]/.test(story.title))) {
    return story.feed === "vietnam" ? "번역·요약 대기 중" : "제목 번역 대기 중";
  }
  return "요약에 필요한 본문이나 수급표를 확인하지 못했습니다. 원문에서 확인해 주세요.";
}

export function StorySummary({ story }: { story: Story }) {
  if (story.country === "한국") return null;
  const edited = story.summary_status === "edited";
  const original = story.translated_title && story.translated_title !== story.title ? story.title : null;
  const lines = story.summary_lines;
  if (!lines || lines.length !== 3 || !(story.reportYear || edited || story.summary_status === "ready")) {
    return (
      <div className="grid min-w-0 gap-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">
        {original && <p>원제 · {original}</p>}
        <p>{pendingMessage(story)}</p>
      </div>
    );
  }
  const label = story.reportYear ? "중국 수급표 요약"
    : edited ? "관리자 검토 요약" : "AI 핵심 요약";
  const more = original || story.numeric_facts?.length || story.translated_excerpt || story.market_impact;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1 text-sm [overflow-wrap:anywhere]">
      <div className="grid min-w-0 gap-1.5 rounded-md bg-muted/55 px-3 py-3">
        <p className="font-semibold text-line-now">{label}</p>
        <ul className="grid min-w-0 grid-cols-1 list-disc gap-1 pl-5 text-base leading-relaxed tabular-nums marker:text-line-now">
          {lines.map((line, index) => <li key={index}>{line}</li>)}
        </ul>
      </div>
      {!!more && (
        <details className="min-w-0">
          <summary className="min-h-11 cursor-pointer content-center font-semibold text-line-now">
            {story.reportYear ? "국내 시장 영향 보기" : "상세 요약 보기"}
          </summary>
          <div className="grid min-w-0 grid-cols-1 gap-3 pb-2 leading-relaxed">
            {story.market_impact && <div>
              <p className="font-semibold">국내 시장 영향 · 서비스 해석</p>
              <p className="text-base">{story.market_impact}</p>
            </div>}
            {!!story.numeric_facts?.length && <p className="tabular-nums">
              <strong>기사 속 수치</strong>　{story.numeric_facts.join(" · ")}
            </p>}
            {story.translated_excerpt && <div>
              <strong>핵심 단락 한글 번역</strong>
              <p className="text-base">{story.translated_excerpt}</p>
            </div>}
            {story.feed === "vietnam" && <p className="text-muted-foreground">출처 · www.lyson.quangngai.gov.vn</p>}
            {original && <p className="text-muted-foreground">원제 · <span lang={story.feed === "vietnam" ? "vi" : undefined}>{original}</span></p>}
          </div>
        </details>
      )}
    </div>
  );
}
