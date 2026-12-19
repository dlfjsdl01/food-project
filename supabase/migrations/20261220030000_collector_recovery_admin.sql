-- Bounded recovery for the collector and an authenticated, admin-only view.
-- This migration is additive. Existing source rows and manual supply reports
-- are not rewritten.

-- Do not let a transient empty aT answer erase a previously valid market day.
create or replace function public.replace_at_market_day(p_date date, p_market text, p_rows jsonb)
returns int
language plpgsql
set search_path = ''
as $$
declare
  n int;
  previous_count int;
begin
  select row_count into previous_count
    from public.at_market_days
   where trade_date = p_date and market_code = p_market;

  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'collector rows must be an array';
  end if;

  -- A zero result is a valid holiday only when no prior garlic rows exist.
  -- Existing rows remain authoritative until a non-empty successful response
  -- replaces them.
  if jsonb_array_length(p_rows) = 0 and coalesce(previous_count, 0) > 0 then
    raise exception 'at-trades empty result for existing data';
  end if;

  delete from public.at_trades where trade_date = p_date and market_code = p_market;
  insert into public.at_trades
  select * from jsonb_populate_recordset(null::public.at_trades, p_rows);
  get diagnostics n = row_count;
  insert into public.at_market_days (trade_date, market_code, row_count, fetched_at)
  values (p_date, p_market, n, now())
  on conflict (trade_date, market_code) do update
    set row_count = excluded.row_count, fetched_at = now();
  return n;
end;
$$;

alter table public.china_grade_prices
  add column if not exists value_origin text not null default 'auto'
    check (value_origin in ('auto', 'manual', 'corrected')),
  add column if not exists locked boolean not null default false;

create table public.china_price_observations (
  article_id bigint not null references public.china_articles(article_id) on delete cascade,
  price_date date not null,
  region text not null,
  kind text not null check (kind in ('diameter', 'type', 'other')),
  label text not null,
  section text not null,
  storage text not null,
  processing text not null,
  approximate boolean not null,
  low numeric not null check (low > 0),
  high numeric not null check (high >= low),
  unit text not null,
  raw_line text not null,
  primary key (article_id, section, storage, processing, label, unit)
);
comment on table public.china_price_observations is 'Raw China price observations outside the five dashboard grades; never mixed into grade prices.';
alter table public.china_price_observations enable row level security;
revoke all on public.china_price_observations from public, anon, authenticated;
grant select, insert, update, delete on public.china_price_observations to service_role;

create function public.save_china_article(p_article jsonb, p_own jsonb, p_derived jsonb, p_observations jsonb, p_reparse boolean)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_reparse then
    -- Never replace a newer article or advance the source fetch timestamp.
    perform 1 from public.china_articles where article_id = (p_article->>'article_id')::bigint
      and body_text = p_article->>'body_text' and price_date = (p_article->>'price_date')::date
      and region = p_article->>'region' for update;
    if not found then return; end if;
  else
  insert into public.china_articles (article_id, region, title, price_date, published_at, url, body_text, fetched_at)
  select a.article_id, a.region, a.title, a.price_date, a.published_at, a.url, a.body_text, now()
    from jsonb_populate_record(null::public.china_articles, p_article) as a
  on conflict (article_id) do update
    set region = excluded.region, title = excluded.title, price_date = excluded.price_date,
        published_at = excluded.published_at, url = excluded.url, body_text = excluded.body_text,
        fetched_at = now();
  end if;

  -- Existing corrections/manual locks are never overwritten by a reparse.
  insert into public.china_grade_prices
    (price_date, region, grade, low, high, article_id, section, storage, raw_name, raw_line)
  select price_date, region, grade, low, high, article_id, section, storage, raw_name, raw_line
    from jsonb_to_recordset(p_own) as g(
      price_date date, region text, grade text, low numeric, high numeric,
      article_id bigint, section text, storage text, raw_name text, raw_line text)
  on conflict (price_date, region, grade) do update
    set low = excluded.low, high = excluded.high, article_id = excluded.article_id,
        section = excluded.section, storage = excluded.storage,
        raw_name = excluded.raw_name, raw_line = excluded.raw_line,
        value_origin = 'auto'
   where not p_reparse and public.china_grade_prices.locked = false
     and public.china_grade_prices.value_origin = 'auto';

  insert into public.china_grade_prices
    (price_date, region, grade, low, high, article_id, section, storage, raw_name, raw_line)
  select price_date, region, grade, low, high, article_id, section, storage, raw_name, raw_line
    from jsonb_to_recordset(p_derived) as g(
      price_date date, region text, grade text, low numeric, high numeric,
      article_id bigint, section text, storage text, raw_name text, raw_line text)
  on conflict (price_date, region, grade) do nothing;

  insert into public.china_price_observations
    (article_id, price_date, region, kind, label, section, storage, processing, approximate, low, high, unit, raw_line)
  select article_id, price_date, region, kind, label, section, storage, processing, approximate, low, high, unit, raw_line
    from jsonb_to_recordset(p_observations) as o(
      article_id bigint, price_date date, region text, kind text, label text, section text, storage text,
      processing text, approximate boolean, low numeric, high numeric, unit text, raw_line text)
  on conflict do nothing;
end;
$$;
revoke all on function public.save_china_article(jsonb,jsonb,jsonb,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.save_china_article(jsonb,jsonb,jsonb,jsonb,boolean) to service_role;

-- Keep an old in-flight function deployment compatible after the new columns
-- were added; it receives no extra observations.
create or replace function public.save_china_article(p_article jsonb, p_own jsonb, p_derived jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.save_china_article(p_article, p_own, p_derived, '[]'::jsonb, false);
end;
$$;
grant execute on function public.save_china_article(jsonb, jsonb, jsonb) to service_role;

-- A single market is insufficient evidence of a national holiday.
create or replace view public.at_days with (security_invoker = true) as
select trade_date, count(*) as markets, sum(row_count) as row_count, max(fetched_at) as fetched_at,
       min(fetched_at) >= ((trade_date + 1)::timestamp at time zone 'Asia/Seoul') and count(*) >= 32 as complete
  from public.at_market_days group by trade_date;

-- Active cursors and retry clocks must survive a change of refresh slot.
create or replace function public.enqueue_collect_jobs(p_jobs jsonb, p_refresh boolean default false)
returns int language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into public.collect_jobs as c(job_key, source, lane, params, priority, sort_key)
  select distinct on (j.job_key) j.job_key, j.source, j.lane, coalesce(j.params, '{}'::jsonb),
    j.priority, coalesce(j.sort_key, '')
  from jsonb_to_recordset(p_jobs) j(job_key text, source text, lane text, params jsonb, priority int, sort_key text)
  order by j.job_key, j.priority
  on conflict (job_key) do update set params = excluded.params, priority = least(c.priority, excluded.priority),
    sort_key = excluded.sort_key, status = 'pending', attempts = 0, last_error = null,
    run_after = now(), locked_until = null, updated_at = now()
  where p_refresh and (
    (c.source in ('at','kamis','china-list','china-article','china-reparse')
       and (c.status = 'done' or (c.status = 'failed' and c.run_after <= now())))
    or (c.source not in ('at','kamis','china-list','china-article','china-reparse')
       and (c.status <> 'running' or c.locked_until < now()))
  );
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Recompute candidates against all dates, including dates with no row at all.
create view public.collector_recovery_jobs with (security_invoker = true) as
with clock as (select (now() at time zone 'Asia/Seoul')::date as today),
missing_at as (
  select today - i as d
  from clock cross join lateral generate_series(3, today - date '2024-01-01') i
  left join public.at_days a on a.trade_date = today - i
  left join public.collect_jobs j on j.job_key = 'at:' || to_char(today-i, 'YYYY-MM-DD')
  where not coalesce(a.complete, false) and (j.job_key is null or j.status = 'done')
  order by (a.markets is not null) desc, d desc limit 14
), kamis as (
  select kind, item_code, survey_date, date_trunc('month',survey_date::timestamp)::date m
  from public.kamis_prices where survey_date >= date '2024-01-01'
  group by kind, item_code, survey_date
), gaps as (
  -- Survey dates are empirical. Only a day bounded by published observations
  -- can cause a series to be queried again, at most once per week.
  select distinct series.kind, series.item, k.m
  from (select distinct m,survey_date from kamis) k
  cross join (values ('wholesale','258'),('retail','258'),('wholesale','244')) series(kind,item)
  cross join clock
  where k.m < date_trunc('month', today::timestamp)
    and exists (select 1 from kamis x where x.kind=series.kind and x.item_code=series.item and x.survey_date between k.survey_date - 14 and k.survey_date - 1)
    and exists (select 1 from kamis x where x.kind=series.kind and x.item_code=series.item and x.survey_date between k.survey_date + 1 and k.survey_date + 14)
    and not exists (select 1 from kamis x where x.kind=series.kind and x.item_code=series.item and x.survey_date=k.survey_date)
), candidates(job_key,source,lane,params,priority,sort_key) as (
  select 'at:' || to_char(d,'YYYY-MM-DD'), 'at', 'datagokr',
         jsonb_build_object('date', d, 'backfill', true), 30, to_char(d,'YYYY-MM-DD') from missing_at
  union all
  select 'kamis:' || g.kind || ':' || g.item || ':' || to_char(g.m,'YYYY-MM'), 'kamis', 'datagokr',
    jsonb_build_object('kind',g.kind,'item',g.item,'from',g.m,'to',(g.m + interval '1 month' - interval '1 day')::date),
    35, to_char(g.m,'YYYY-MM') from gaps g
  union all
  select 'china-reparse:v1','china-reparse','dasuan','{}'::jsonb,40,''
  union all
  select 'china-rescan:' || to_char(today,'YYYY-MM'),'china-list','dasuan',
    jsonb_build_object('page',1,'rescan',true), 110, '' from clock
), eligible as (
  select c.* from candidates c left join public.collect_jobs j using(job_key)
   where j.job_key is null or (j.status = 'done' and (c.source='at'
      or (c.source='kamis' and j.updated_at < now() - interval '7 days')))
), retry as (
  select job_key, source, lane, params, least(priority, 45) priority, sort_key
    from public.collect_jobs
   where status='failed' and run_after <= now() and updated_at <= now() - interval '15 minutes'
     and source in ('at','kamis','china-list','china-article','china-reparse')
   order by (source='at'), updated_at, sort_key desc limit 14
)
select * from eligible union all select * from retry;
revoke all on public.collector_recovery_jobs from anon, authenticated, public;
grant select on public.collector_recovery_jobs to service_role;

-- Never grant clients access to the raw queue (params, URL, last_error).
create function public.collector_admin_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  result jsonb;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise insufficient_privilege using message = 'admin role required';
  end if;
  with dates as (
    select today - i as d from generate_series(1, today - date '2024-01-01') i
  ), surveys as (
    select survey_date d, bool_or(kind='wholesale' and item_code='244') w244,
      bool_or(kind='wholesale' and item_code='258') w258, bool_or(kind='retail' and item_code='258') r258
    from public.kamis_prices group by survey_date
  ), articles as (
    select price_date d, count(*) n from public.china_articles group by price_date
  ), grades as (
    select price_date d, count(*) n from public.china_grade_prices group by price_date
  ), queue as (
    select case when source like 'china-%' then 'china' else source end as group_name,
      source,status,attempts,run_after,updated_at,
      case when source='at' then params->>'date'
           when source='kamis' then concat_ws(' · ', params->>'kind',params->>'item',params->>'from',params->>'to')
           when source='china-article' then sort_key
           when source='china-list' then concat(params->>'page','쪽')
           when source='china-reparse' then concat('문서 ',coalesce(params->>'after','0'),' 이후') end target,
      case when last_error ilike '%timeout%' or last_error ilike '%timed out%' then '시간 초과'
           when last_error like '%HTTP 5%' then '외부 서버 오류'
           when last_error like '%HTTP 429%' then '호출 제한'
           when last_error ilike '%empty%' or last_error ilike '%incomplete%' then '응답 누락'
           when last_error is not null then '기타 오류' end reason
    from public.collect_jobs where status <> 'done'
      and source in ('at','kamis','china-list','china-article','china-reparse')
  ), summary(source,name,latest_date,last_coverage) as (values
    ('at','aT 도매 정산',(select max(trade_date) from public.at_days where complete and row_count > 0),
       (select max(trade_date) from public.at_days where complete)),
    ('kamis','KAMIS 조사 가격',(select max(d) from surveys),(select max(d) from surveys where w258 and r258)),
    ('china','중국 산지 시세',(select max(d) from grades),(select max(d) from articles))
  ), missing as (
    select d, label from dates
      left join public.at_days a on a.trade_date=d
      left join articles using(d) left join grades using(d) left join surveys using(d)
      cross join lateral (values
        ('aT 미저장', a.trade_date is null),
        ('aT 시장 일부·마감 미확인', a.trade_date is not null and not a.complete),
        ('KAMIS 전체 미공시 평일', w244 is null and extract(isodow from d) < 6),
        ('KAMIS 피마늘 도매 미공시 후보', not w244),
        ('KAMIS 깐마늘 도매 미공시 후보', not w258),
        ('KAMIS 깐마늘 소매 미공시 후보', not r258),
        ('중국 원문 없음', articles.n is null),
        ('중국 원문 있음 · 5등급 없음', articles.n is not null and grades.n is null)
      ) labels(label,missing) where labels.missing
  )
  select jsonb_build_object(
    'sources', (select jsonb_agg(to_jsonb(s) || jsonb_build_object(
      'pending_count',(select count(*) from queue q where q.group_name=s.source and q.status='pending'),
      'failed_count',(select count(*) from queue q where q.group_name=s.source and q.status='failed'),
      'running_count',(select count(*) from queue q where q.group_name=s.source and q.status='running')
    )) from summary s),
    'jobs', coalesce((select jsonb_agg(to_jsonb(j)) from (
      select source,status,attempts,run_after,updated_at,target,reason from queue order by updated_at desc,source,target limit 100
    ) j),'[]'::jsonb),
    'gaps', coalesce((select jsonb_agg(to_jsonb(g)) from (
      select label, array_agg(d order by d) days from missing group by label order by label
    ) g),'[]'::jsonb),
    'specs', (select count(*) from public.china_price_observations),
    'kamis_last', (select jsonb_build_array(max(d) filter(where w244),max(d) filter(where w258),max(d) filter(where r258)) from surveys)
  ) into result;
  return result;
end;
$$;
revoke all on function public.collector_admin_status() from public, anon, authenticated;
grant execute on function public.collector_admin_status() to authenticated;
