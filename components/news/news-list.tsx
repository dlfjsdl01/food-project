import { toggleNewsFavorite } from "@/app/news/actions";
import { SourceLinks } from "./source-links";
import { NewsForm } from "./news-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { categories, countries, type Group, labels, stages, type Story, todayKst } from "@/lib/supply-news/model";
import { StorySummary } from "./story-summary";
import { DateField } from "./date-field";

export { DateField };

export const fieldClass = "min-h-11 w-full max-w-full min-w-0 rounded-md border bg-card px-3 text-base";
export function Choice(
  { name, title, value, options, all, wide }: { name: string; title: string; value?: string; options: readonly string[]; all?: boolean; wide?: boolean },
) {
  return (
    <label className={wide ? "col-span-full grid min-w-0 grid-cols-1 gap-1 text-sm sm:col-span-1" : "grid min-w-0 grid-cols-1 gap-1 text-sm"}>
      {title}
      <select className={fieldClass} name={name} defaultValue={value}>
        {all && <option value="">전체</option>}
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  );
}

export function Editor({ item, note }: { item?: Story; note?: string }) {
  return (
    <details className="min-w-0 border-t">
      <summary className="min-h-11 cursor-pointer content-center font-semibold text-line-now">
        {item ? "상태·분류·비공개 메모 수정" : "＋ 원문 링크 직접 등록"}
      </summary>
      <NewsForm
        editing={!!item}
        translation={item && item.country !== "한국" ? (
          <>
            {item.reportYear && (
              <p className="text-muted-foreground sm:col-span-2">
                수급표에서 가져온 전망입니다. 직접 수정해 저장하면 이후 수급표가 바뀌어도 관리자 작성 내용이 유지됩니다.
              </p>
            )}
            <label className="min-w-0 sm:col-span-2">
              한글 제목
              <input className={fieldClass} name="translated_title" required defaultValue={item.translated_title || (/[가-힣]/.test(item.title) ? item.title : "")} maxLength={300} />
            </label>
            <label className="min-w-0 sm:col-span-2">
              핵심 단락 한글 번역
              <textarea name="excerpt" className={fieldClass + " py-2"} rows={3} maxLength={1300} defaultValue={item.translated_excerpt ?? ""} />
            </label>
            <label className="min-w-0">
              핵심 요약 · 한 줄에 한 문장씩 3줄
              <textarea className={fieldClass + " py-2"} name="summary_lines" defaultValue={item.summary_lines?.join("\n") ?? ""} rows={4} />
            </label>
            <label className="min-w-0">
              기사에 나온 수치 · 한 줄에 하나씩
              <textarea className={fieldClass + " py-2"} name="numeric_facts" defaultValue={item.numeric_facts?.join("\n") ?? ""} rows={4} />
            </label>
            <label className="min-w-0 sm:col-span-2">
              국내 시장 영향 · 서비스 해석임을 고려해 조건부로 작성
              <textarea className={fieldClass + " py-2"} name="market_impact" defaultValue={item.market_impact ?? ""} maxLength={240} rows={3} />
            </label>
          </>
        ) : null}
        footer={(
          <label className="min-w-0 sm:col-span-2">
            관리자 전용 메모<textarea className={fieldClass + " py-2"} name="note" defaultValue={note} maxLength={800} />
          </label>
        )}
      >
        {item ? <input type="hidden" name="id" value={item.id} /> : (
          <>
            <label className="min-w-0 sm:col-span-2">
              소식 제목 · 직접 작성<input className={fieldClass} name="title" required maxLength={300} />
            </label>
            <label className="min-w-0 sm:col-span-2">
              원문 주소 · https만 지원<input
                className={fieldClass}
                name="url"
                required
                type="url"
                maxLength={2048}
                placeholder="https://…"
              />
            </label>
            <Choice name="country" title="국가" options={countries} />
            <DateField label="원문 발표일" name="published_at" required max={todayKst()} />
          </>
        )}
        <Choice name="category" title="주제" value={item?.category} options={categories} />
        <Choice name="stage" title="진행 단계" value={item?.stage ?? "보도"} options={stages} />
        <label className="min-w-0 sm:col-span-2">
          같은 사건 묶기 · 국가와 단계가 같은 기사에 동일한 이름 입력
          <input className={fieldClass} name="event_name" defaultValue={item?.event_name ?? ""} maxLength={100} />
        </label>
        <label className="min-w-0 sm:col-span-2">
          공개 상태<select name="status" className={fieldClass} defaultValue={item?.status ?? "reviewing"}>
            {Object.entries(labels).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>
      </NewsForm>
    </details>
  );
}

export function NewsList({ groups, favorites, notes }: { groups: Group[]; favorites: Set<string>; notes: Map<string, string> | null }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {groups.map((group) => {
        const item = group.lead;
        const id = group.links.find((g) => favorites.has(g.id))?.id ?? item.id;
        const starred = favorites.has(id);
        return (
          <Card className="min-w-0 gap-2 px-4 py-4 sm:px-5" key={item.id}>
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {item.published_at} · {item.country} · {item.category} ·{" "}
                  <span className="font-semibold text-line-now">{item.stage}</span>
                  {notes && " · " + labels[item.status]}
                </p>
                <h2 className="mt-1 text-lg font-semibold [overflow-wrap:anywhere]">{notes ? item.translated_title || item.title : group.name}</h2>
              </div>
              {item.status === "published" && (
                <form className="shrink-0" action={toggleNewsFavorite}>
                  <input type="hidden" name="news_id" value={id} />
                  <input type="hidden" name="remove" value={starred ? "1" : "0"} />
                  <Button
                    variant="outline"
                    size="icon"
                    type="submit"
                    aria-pressed={starred}
                    aria-label={item.title + " 즐겨찾기 " + (starred ? "해제" : "추가")}
                  >
                    {starred ? "★" : "☆"}
                  </Button>
                </form>
              )}
            </div>
            {group.links.map(s => <StorySummary key={s.id} story={s} />)}
            <SourceLinks group={group} />
            {notes && <Editor item={item} note={notes.get(item.id)} />}
          </Card>
        );
      })}
      {!groups.length && <Card className="p-6 text-center">조건에 맞는 소식이 없습니다.</Card>}
    </div>
  );
}
