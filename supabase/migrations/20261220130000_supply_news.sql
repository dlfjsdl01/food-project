-- Store links, not the body. No news state is needed to load the price tables.
create table public.news_feeds (
  id text primary key, slot text, attempts integer not null default 0,
  state text not null default 'waiting' check (state in ('waiting','running','ok','error')),
  tried_at timestamptz, last_success timestamptz, matched int, reason text
);
insert into public.news_feeds (id) values ('press'),('notice'),('clarify'),('bid'),('china'),('vietnam');

create table public.supply_news (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 300),
  canonical_url text not null unique check (length(canonical_url) <= 2048 and canonical_url ~ '^https://[a-z0-9.-]+/'),
  source text not null check(length(trim(source)) between 1 and 100),
  feed text references public.news_feeds(id),
  country text not null check(country in ('한국','중국','베트남','미국','인도','스페인','이집트','국제','기타')),
  category text not null check(category in ('수급','가격','정책','날씨','수확','재고','수입')),
  stage text not null check(stage in ('발표','계획','입찰','낙찰','통관 실적','전망','조사','정정','취소','보도')),
  published_at date not null,
  status text not null default 'new' check (status in ('new','reviewing','published','hidden')),
  event_name text check (length(event_name) between 1 and 100),
  collected_at timestamptz not null default now()
);
create index supply_news_latest on public.supply_news(status, published_at desc, id);
create table public.news_notes (
  news_id uuid primary key references public.supply_news on delete cascade,
  note text not null check(length(note)<=800)
);
create table public.supply_news_favorites (
  user_id uuid not null references auth.users on delete cascade,
  news_id uuid not null references public.supply_news on delete cascade,
  primary key (user_id, news_id)
);
-- Admin browser can initiate one shared reservation. Cache contains no titles, URLs or notes.
create table public.news_briefs (
  day date not null default ((now() at time zone 'Asia/Seoul')::date),
  window_days integer not null check (window_days in (1,7)),
  signature text not null check(length(signature)<=100),
  picked jsonb check (jsonb_typeof(picked)='array' and pg_column_size(picked)<1024),
  primary key(day,window_days)
);

alter table public.news_feeds enable row level security;
alter table public.supply_news enable row level security;
alter table public.news_notes enable row level security;
alter table public.supply_news_favorites enable row level security;
alter table public.news_briefs enable row level security;
revoke all on public.news_feeds,public.supply_news,public.news_notes,public.supply_news_favorites,public.news_briefs from public,anon,authenticated;
grant select on public.news_feeds,public.supply_news,public.news_briefs to authenticated;
grant select,insert,update on public.news_notes to authenticated;
grant select,insert,delete on public.supply_news_favorites to authenticated;
grant insert(title,canonical_url,country,category,source,published_at,stage,status,event_name),update(status,event_name,category,stage) on public.supply_news to authenticated;
grant insert(window_days,signature),update(picked) on public.news_briefs to authenticated;
grant select,insert,update on public.supply_news,public.news_feeds to service_role;

create policy feed_status on public.news_feeds for select to authenticated using (true);
create policy news_read on public.supply_news for select to authenticated using (
  (status='published' and published_at <= (now() at time zone 'Asia/Seoul')::date)
  or (select auth.jwt()->'app_metadata'->>'role')='admin'
);
create policy news_add on public.supply_news for insert to authenticated
 with check ((select auth.jwt()->'app_metadata'->>'role')='admin' and feed is null);
create policy news_change on public.supply_news for update to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role')='admin')
 with check ((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy private_notes on public.news_notes for all to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role')='admin')
 with check ((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy fav_read on public.supply_news_favorites for select to authenticated using (user_id=(select auth.uid()));
create policy fav_remove on public.supply_news_favorites for delete to authenticated using (user_id=(select auth.uid()));
create policy fav_add on public.supply_news_favorites for insert to authenticated with check (
 user_id=(select auth.uid()) and exists(select from public.supply_news n where n.id=news_id and n.status='published'));
create policy brief_read on public.news_briefs for select to authenticated using (true);
create policy brief_start on public.news_briefs for insert to authenticated with check (
 (select auth.jwt()->'app_metadata'->>'role')='admin' and day=(now() at time zone 'Asia/Seoul')::date);
create policy brief_finish on public.news_briefs for update to authenticated using (
 (select auth.jwt()->'app_metadata'->>'role')='admin' and day=(now() at time zone 'Asia/Seoul')::date and picked is null)
 with check ((select auth.jwt()->'app_metadata'->>'role')='admin');

-- The existing two-minute tick claims a single due source. A failed or interrupted
-- request cannot starve later sources. Only the service role can claim work.
create function public.claim_news_feed() returns text language plpgsql security invoker set search_path='' as $$
declare
 local_now timestamp := now() at time zone 'Asia/Seoul';
 h int := extract(hour from local_now);
 current_slot text := local_now::date::text || '-' || (case when h>=18 then '18' when h>=13 then '13' else '06' end);
 selected text;
begin
 if h<6 then return null; end if;
 update public.news_feeds f
    set state='running', tried_at=now(), reason=null, slot=current_slot,
        attempts=case when slot=current_slot then attempts+1 else 1 end
 where f.id=(
   select id from public.news_feeds
   where slot is distinct from current_slot or
    (state in ('error','running') and attempts<3 and tried_at<=now()-interval '10 minutes')
   order by tried_at nulls first, id limit 1 for update skip locked
 ) returning f.id into selected;
 return selected;
end $$;
revoke all on function public.claim_news_feed() from public,anon,authenticated;
grant execute on function public.claim_news_feed() to service_role;


-- Manually verified references from the review, with our own short subject labels.
insert into public.supply_news(title,canonical_url,source,country,category,published_at,stage,status,event_name) values
 ('마늘 저율관세할당 물량 2,000톤 우선 도입 계획 보도','https://nwww.newsis.com/view/NISX20261218_0003915672','뉴시스','한국','수입','2026-12-18','계획','published','2026년 12월 마늘 저율관세 물량 2,000톤 도입 계획'),
 ('겨울철 마늘 수입 계획 관련 보도','https://www.foodnews.co.kr/news/articleView.html?idxno=121494','식품저널','한국','수입','2026-12-18','계획','published','2026년 12월 마늘 저율관세 물량 2,000톤 도입 계획'),
 ('중국 마늘 생산·수출·재고 전망과 주요 산지 현황','https://scs.moa.gov.cn/jcyj/202610/t20261009_6488437.htm','중국 농업농촌부','중국','재고','2026-09-22','전망','published',null)
on conflict (canonical_url) do nothing;

-- Stop spending the backlog on a currently unavailable source. Recent jobs and
-- jobs for other sources can run. Never rewrite the history cursor/attempt count.
create index collect_jobs_recent_errors on public.collect_jobs (source,updated_at desc)
 where last_error is not null and status in ('pending','failed');
create or replace function public.claim_collect_job(p_lane text, p_exclude_sources text[] default '{}')
returns setof public.collect_jobs language sql set search_path='' as $$
  with cooling as materialized (
    select distinct source from public.collect_jobs
     where p_lane='datagokr' and source in ('at','kamis') and status in ('pending','failed')
       and updated_at > now()-interval '10 minutes' and last_error is not null
       and last_error ~* '(timeout|timed out|HTTP 5|HTTP 429)'
  )
  update public.collect_jobs j
    set status='running',attempts=j.attempts+1,locked_until=now()+interval '5 minutes',updated_at=now()
  where j.job_key=(
    select c.job_key from public.collect_jobs c
    where c.lane=p_lane and c.run_after<=now() and not(c.source=any(p_exclude_sources))
      and (c.status='pending' or (c.status='running' and c.locked_until<now()))
      and (c.source not in (select source from cooling)
        or (c.source='kamis' and c.job_key like 'kamis:%:recent')
        or (c.source='at' and c.sort_key>=((now() at time zone 'Asia/Seoul')::date-2)::text))
    order by case
      when c.source='at' and c.sort_key=((now() at time zone 'Asia/Seoul')::date-1)::text then 1
      when c.source='kamis' and c.job_key like 'kamis:%:recent' then 2
      when c.source='at' and c.sort_key>=((now() at time zone 'Asia/Seoul')::date-2)::text then 3
      else 4 end, c.priority, c.sort_key desc,c.run_after
    limit 1 for update skip locked)
  returning j.*;
$$;
revoke all on function public.claim_collect_job(text,text[]) from public,anon,authenticated;
grant execute on function public.claim_collect_job(text,text[]) to service_role;
