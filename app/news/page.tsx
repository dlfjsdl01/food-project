import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Digests, OverseasBrief } from "@/components/dashboard/period-summary";
import { Choice, Editor, fieldClass, NewsList } from "@/components/news/news-list";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { categories, countries, dateOk, groupStories, stages, type Story, todayKst } from "@/lib/supply-news/model";
import { columns, loadBrief } from "@/lib/supply-news/read";
import { createClient } from "@/lib/supabase/server";
import { feeds } from "@/supabase/functions/_shared/news.ts";

export const metadata: Metadata = { title: "마늘 수급 소식 · 마늘 모니터링 시스템" };
const messages: Record<string, string> = {
  saved: "저장했습니다.",
  invalid: "원문 주소와 필수 항목, 날짜를 확인하세요.",
  failed: "저장하지 못했습니다. 관리자 권한을 확인하세요.",
  duplicate: "이미 등록된 원문 주소입니다.",
  note: "소식은 저장했지만 메모는 저장하지 못했습니다.",
  favorite: "즐겨찾기를 저장하지 못했습니다.",
};
const stamp = (time: string | null) =>
  time
    ? new Date(time).toLocaleString("ko-KR", {
      timeZone: "Asia/Seoul",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
    : "없음";

export default async function NewsPage({ searchParams }: PageProps<"/news">) {
  const sp = await searchParams;
  const db = await createClient();
  const { data: auth } = await db.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  const admin = auth.claims.app_metadata?.role === "admin";
  const val = (k: string) => typeof sp[k] === "string" ? sp[k] : "";
  const manage = admin && val("manage") === "1";
  const today = todayKst();
  const to = dateOk(val("to")) && val("to") <= today ? val("to") : today;
  const from = dateOk(val("from")) ? val("from") : "";
  const page = Math.min(10000, Math.max(1, parseInt(val("page")) || 1));
  const q = val("q").trim().slice(0, 80);
  const favorited = val("favorite") === "1";
  const briefPromise = loadBrief(db, to, admin).catch(() => null);
  const fav = await db.from("supply_news_favorites").select("news_id").eq("user_id", auth.claims.sub);
  const favorites = new Set<string>((fav.data ?? []).map((f) => f.news_id));
  let query = db.from("supply_news").select(columns).lte("published_at", to);
  if (!manage) query = query.eq("status", "published");
  if (from) query = query.gte("published_at", from);
  if (val("country")) query = query.eq("country", val("country"));
  if (val("category")) query = query.eq("category", val("category"));
  if (val("stage")) query = query.eq("stage", val("stage"));
  if (q) {
    const term = q.replace(/[^\p{L}\p{M}\p{N} ]/gu, " ").trim().replace(/\s+/g, "%");
    if (term) query = query.or(["title", "translated_title", "event_name"].map(k => k + ".ilike.%" + term + "%").join(","));
    else query = query.ilike("title", "%" + q.replace(/[\\%_]/g, c => "\\" + c) + "%");
  }
  if (favorited && favorites.size) query = query.in("id", [...favorites]);
  const size = 30;
  const list = favorited && !favorites.size
    ? { data: [], error: null }
    : await query.order("published_at", { ascending: false }).order("id").range((page - 1) * size, page * size);
  const more = (list.data?.length ?? 0) > size;
  const items = (list.data ?? []).slice(0, size) as Story[];
  const groups = manage ? items.flatMap((item) => groupStories([item])) : groupStories(items);
  const notes = manage && items.length ? await db.from("news_notes").select("news_id,note").in("news_id", items.map((i) => i.id)) : null;
  const brief = await briefPromise;
  const url = (p: number) => {
    const params = new URLSearchParams({ page: String(p) });
    for (const key of ["q", "country", "category", "stage", "favorite", "manage", "from", "to"]) if (val(key)) params.set(key, val(key));
    return "/news?" + params;
  };
  return (
    <main className="mx-auto grid max-w-[920px] gap-4 px-4 py-5 text-base sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/" className="inline-flex min-h-11 items-center text-sm underline">‹ 아침 화면으로</Link>
          <h1 className="text-xl font-bold">{manage ? "소식 등록과 수집 관리" : "마늘 수급 소식"}</h1>
        </div>
        {admin && (
          <Link href={manage ? "/news" : "/news?manage=1"} className={buttonVariants({ variant: "outline" })}>
            {manage ? "공개 목록 보기" : "뉴스 관리"}
          </Link>
        )}
      </header>
      {Object.hasOwn(messages, val("result")) && <p role="status">{messages[val("result")]}</p>}
      {manage
        ? (
          <Card className="gap-3 p-4">
            <h2 className="font-semibold">자동 수집 · 한국 시간 06시, 13시, 18시부터 순차 확인</h2>
            {!brief || brief.statusError ? <p>수집 상태를 읽을 수 없습니다.</p> : feeds.map((feed) => {
              const s = brief.states.find((f) => f.id === feed.key);
              return (
                <div className="flex flex-wrap justify-between gap-1 border-t pt-2 text-sm" key={feed.key}>
                  <a
                    href={feed.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center font-medium underline"
                  >
                    {feed.label} ↗
                  </a>
                  <div>
                    <p>
                      {s?.state === "ok"
                        ? "마늘 관련 " + s.matched + "건"
                        : s?.state === "error"
                        ? s.reason + " · 시도 " + s.attempts + "/3"
                        : s?.state === "running"
                        ? "수집 중"
                        : "대기"}
                    </p>
                    <p className="text-muted-foreground">마지막 성공 {stamp(s?.last_success ?? null)}</p>
                  </div>
                </div>
              );
            })}
            <p className="text-sm">공개한 소식만 직원에게 보입니다. 관리자 메모는 AI에 보내지 않습니다.</p>
            <Editor />
          </Card>
        )
        : brief && (
          <Card className="gap-3 p-4">
            <h2 className="font-semibold">전체 소식 요약 · {to} 기준</h2>
            <OverseasBrief news={brief} />
            <Digests news={brief} />
          </Card>
        )}
      <form className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
        {manage && <input type="hidden" name="manage" value="1" />}
        <Choice all name="country" title="국가" options={countries} value={val("country")} />
        <Choice all name="category" title="분류" options={categories} value={val("category")} />
        <Choice all name="stage" title="진행 단계" options={stages} value={val("stage")} />
        <label className="grid min-w-0 gap-1 text-sm">
          시작일<input className={fieldClass} name="from" type="date" max={today} defaultValue={from} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          종료일<input className={fieldClass} name="to" type="date" max={today} defaultValue={to} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          제목·한글 번역 검색<input type="search" className={fieldClass} name="q" defaultValue={q} maxLength={80} />
        </label>
        <label className="col-span-2 flex min-h-11 items-center gap-2 sm:col-span-1">
          <input type="checkbox" className="size-5" name="favorite" value="1" defaultChecked={favorited} />즐겨찾기만
        </label>
        <Link href={manage ? "/news?manage=1" : "/news"} className={buttonVariants({ variant: "outline" })}>조건 지우기</Link>
        <Button type="submit">조회</Button>
      </form>
      {from > to
        ? <p role="alert">시작일을 종료일 이전으로 지정하세요.</p>
        : list.error || notes?.error || fav.error
        ? <p role="alert">소식을 불러오지 못했습니다. 잠시 후 다시 시도하세요.</p>
        : (
          <NewsList
            groups={groups}
            favorites={favorites}
            notes={manage ? new Map((notes?.data ?? []).map((n) => [n.news_id, n.note])) : null}
          />
        )}
      <nav className="flex justify-between gap-3">
        {page > 1 && <Link className={buttonVariants({ variant: "outline" })} href={url(page - 1)}>이전</Link>}
        {more && <Link className={buttonVariants({ variant: "outline" })} href={url(page + 1)}>다음</Link>}
      </nav>
    </main>
  );
}
