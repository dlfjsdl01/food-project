-- Public survey prices are provisional until replaced by the normal API.
alter table public.kamis_prices add column price_origin text not null default 'api'
  check (price_origin in ('api','kamis_web'));

-- A reservation is atomic even when two scheduled ticks overlap. Limit each
-- candidate to four checks per day and the whole fallback to one date per tick.
create function public.claim_kamis_public() returns date
language plpgsql security invoker set search_path = '' as $$
declare
  local_time timestamp := now() at time zone 'Asia/Seoul';
  target date;
  claimed text;
begin
  if not exists (
    select 1 from public.collect_jobs where source='kamis' and job_key like 'kamis:%:recent'
      and status in ('pending','failed','running') and updated_at >= now() - interval '12 hours'
      and last_error ~* '(timeout|timed out|HTTP 5|empty recent|incomplete)'
  ) then return null; end if;
  select d into target
  from (select local_time::date - i as d from generate_series(0,14) i) dates
  left join public.collector_state s on s.key='kamis-web:'||d::text
  where extract(isodow from d) <= 5 and (d < local_time::date or local_time::time >= time '17:00')
    and (s.key is null or s.updated_at < now()-interval '6 hours')
    and (select count(distinct (kind,item_code)) from public.kamis_prices k
          where k.survey_date=d and (kind,item_code) in (('wholesale','244'),('wholesale','258'),('retail','258'))) < 3
  order by d desc limit 1;
  if target is null then return null; end if;
  insert into public.collector_state as s(key,value,updated_at)
  values ('kamis-web:'||target::text,jsonb_build_object('date',target),now())
  on conflict (key) do update set updated_at=excluded.updated_at
  where s.updated_at < now()-interval '6 hours' returning key into claimed;
  if claimed is not null then return target; end if;
  return null;
end;
$$;
revoke all on function public.claim_kamis_public() from public,anon,authenticated;
grant execute on function public.claim_kamis_public() to service_role;

-- Official aT settlement web reports do not have the same grouping or
-- identifiers as the API. Keep them out of at_trades and at_daily.
create table public.at_public_days (
  trade_date date primary key, published integer not null check(published between 1 and 300),
  markets integer not null check(markets>0), observations jsonb not null,
  fetched_at timestamptz not null default now(),
  check(jsonb_typeof(observations)='array' and jsonb_array_length(observations) between markets and published)
);
alter table public.at_public_days enable row level security;
revoke all on public.at_public_days from public, anon, authenticated;
grant select,insert on public.at_public_days to service_role;

create function public.claim_at_public() returns date
language plpgsql security invoker set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  target date;
  claimed text;
begin
  if not exists (
    select 1 from public.collect_jobs where source='at' and status in ('pending','failed','running')
      and updated_at >= now() - interval '12 hours' and last_error ~* '(timeout|timed out|HTTP 5|incomplete)'
  ) then return null; end if;
  -- One recent day per tick, then no more than one historical date per six hours.
  select d into target
  from (select today - i as d from generate_series(1,today-date '2024-01-01') i) dates
  left join public.at_days a on a.trade_date=d
  left join public.collector_state s on s.key='at-web:'||d::text
  where not coalesce(a.complete,false) and not exists(select 1 from public.at_public_days x where x.trade_date=d)
    and (s.key is null or s.updated_at < now() - case when d>=today-6 then interval '6 hours' else interval '7 days' end)
    and (d>=today-6 or (extract(isodow from d)<>7 and not exists(
      select 1 from public.collector_state where key like 'at-web:%' and updated_at > now()-interval '6 hours'
        and key < 'at-web:'||(today-6)::text)))
  order by (d>=today-6) desc, (extract(isodow from d)=7), d desc limit 1;
  if target is null then return null; end if;
  insert into public.collector_state as s(key,value,updated_at)
  values ('at-web:'||target::text,jsonb_build_object('date',target),now())
  on conflict (key) do update set updated_at=excluded.updated_at
  where s.updated_at < now()-interval '6 hours' returning key into claimed;
  if claimed is not null then return target; end if;
  return null;
end;
$$;
revoke all on function public.claim_at_public() from public,anon,authenticated;
grant execute on function public.claim_at_public() to service_role;

-- Only actual new observations generate evidence. Queue completions, repeated
-- upserts and 32 empty market responses must never create recovered price rows.
create table collector_private.recovered_prices (
  source text not null, target text not null, method text not null,
  added bigint not null check (added > 0), observed_at timestamptz not null default now(),
  primary key (source,target,method)
);
alter table collector_private.recovered_prices enable row level security;
revoke all on collector_private.recovered_prices from public,anon,authenticated;

create function collector_private.record_kamis() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into collector_private.recovered_prices as history(source,target,method,added)
  select 'kamis',concat_ws(' · ',n.survey_date,n.kind,n.item_code),n.price_origin,count(*)
  from incoming n
  where n.price > 0 and (n.price_origin='kamis_web' or
    (n.survey_date < (now() at time zone 'Asia/Seoul')::date and exists (
      select 1 from public.collect_jobs j
       where j.source='kamis' and j.status='running' and j.params->>'kind'=n.kind and j.params->>'item'=n.item_code
         and (j.last_error is not null or j.params->>'recovery'='true')
         and n.survey_date between (j.params->>'from')::date and (j.params->>'to')::date
    )))
  group by n.survey_date,n.kind,n.item_code,n.price_origin
  on conflict (source,target,method) do update set added=history.added+excluded.added, observed_at=now();
  return null;
end;
$$;
revoke all on function collector_private.record_kamis() from public,anon,authenticated;
create trigger record_kamis_recovery after insert on public.kamis_prices
referencing new table as incoming for each statement execute function collector_private.record_kamis();

create function collector_private.record_at() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cutoff timestamptz := (new.trade_date+1)::timestamp at time zone 'Asia/Seoul';
  n bigint;
begin
  if new.fetched_at < cutoff then return null; end if;
  -- A refresh of an already complete day is not a recovery.
  if tg_op='UPDATE' and old.fetched_at >= cutoff and
      (old.row_count > 0 or exists (select 1 from public.at_market_days
        where trade_date=new.trade_date and market_code<>new.market_code and row_count>0)) then
    return null;
  end if;
  select row_count into n from public.at_days where trade_date=new.trade_date and complete and markets=32 and row_count>0;
  if n is null or n <> (select count(*) from public.at_trades where trade_date=new.trade_date) then return null; end if;
  if new.trade_date >= (now() at time zone 'Asia/Seoul')::date-1 and not exists (
    select 1 from public.collect_jobs where job_key='at:'||new.trade_date::text
      and (last_error is not null or params->>'recovery'='true')
  ) then return null; end if;
  insert into collector_private.recovered_prices(source,target,method,added)
    values ('at',new.trade_date::text,'api',n) on conflict do nothing;
  return null;
end;
$$;
revoke all on function collector_private.record_at() from public,anon,authenticated;
create trigger record_at_recovery after insert or update on public.at_market_days
  for each row execute function collector_private.record_at();

create or replace function public.enqueue_collect_jobs(p_jobs jsonb, p_refresh boolean default false)
returns int language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into public.collect_jobs as c(job_key, source, lane, params, priority, sort_key)
  select distinct on (j.job_key) j.job_key, j.source, j.lane, coalesce(j.params, '{}'::jsonb),
    j.priority, coalesce(j.sort_key, '')
  from jsonb_to_recordset(p_jobs) j(job_key text, source text, lane text, params jsonb, priority int, sort_key text)
  order by j.job_key, j.priority
  on conflict (job_key) do update set
    params = case when c.status='failed' and c.source in ('at','kamis') then
      (case when c.source='at' or c.params ? 'page' then c.params else excluded.params end)
      || '{"recovery":true}'::jsonb else excluded.params end, priority = least(c.priority, excluded.priority),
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

create or replace view public.collector_recovery_jobs with (security_invoker = true) as
with clock as (select (now() at time zone 'Asia/Seoul')::date as today),
missing_at as (
  select today - i as d
  from clock cross join lateral generate_series(7, today - date '2024-01-01') i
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
         jsonb_build_object('date', d, 'backfill', true, 'recovery', true), 30, to_char(d,'YYYY-MM-DD') from missing_at
  union all
  select 'kamis:' || g.kind || ':' || g.item || ':' || to_char(g.m,'YYYY-MM'), 'kamis', 'datagokr',
    jsonb_build_object('kind',g.kind,'item',g.item,'from',g.m,'to',(g.m + interval '1 month' - interval '1 day')::date,'recovery',true),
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
  select job_key, source, lane, params || '{"recovery":true}'::jsonb, least(priority, 45) priority, sort_key
    from public.collect_jobs
   where status='failed' and run_after <= now() and updated_at <= now() - interval '15 minutes'
     and source in ('at','kamis','china-list','china-article','china-reparse')
   order by case
     when source='at' and sort_key >= (select (today-6)::text from clock) then 0
     when source='kamis' and job_key like '%:recent' then 0
     else 1 end, updated_at, sort_key desc, job_key limit 14
)
select * from eligible union all select * from retry;
revoke all on public.collector_recovery_jobs from anon, authenticated, public;
grant select on public.collector_recovery_jobs to service_role;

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
      and c.source not in (select source from cooling)
    order by case
      when c.source='kamis' and c.job_key like 'kamis:%:recent' then 1
      when c.source='at' and c.sort_key between ((now() at time zone 'Asia/Seoul')::date-6)::text
        and ((now() at time zone 'Asia/Seoul')::date-1)::text
        and extract(isodow from (case when c.source='at' then c.params->>'date' end)::date) < 7
        and not exists (select 1 from public.at_days a where a.trade_date=(case when c.source='at' then c.params->>'date' end)::date and a.complete) then 2
      when c.source='at' and c.sort_key>=((now() at time zone 'Asia/Seoul')::date-6)::text then 3
      else 4 end, c.priority, c.sort_key desc,c.run_after,c.job_key
    limit 1 for update skip locked)
  returning j.*;
$$;
revoke all on function public.claim_collect_job(text,text[]) from public,anon,authenticated;
grant execute on function public.claim_collect_job(text,text[]) to service_role;

create or replace function collector_private.admin_jobs(
  p_status text default '', p_source text default '', p_offset int default 0, p_limit int default 100
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise insufficient_privilege using message = 'admin role required';
  end if;
  if p_status is null or p_source is null or p_offset is null or p_limit is null or
     p_status not in ('', 'pending', 'running', 'failed', 'recovered') or
     p_source not in ('', 'at', 'kamis', 'china-list', 'china-article', 'china-reparse') or
     p_offset < 0 or p_limit < 1 or p_limit > 100 then
    raise invalid_parameter_value using message = 'invalid collector filter';
  end if;
  with items as (
      select job_key, source, status, attempts, null::bigint as confirmed_rows, run_after, updated_at,
        case when status='pending' then
          case when last_error is not null or params->>'recovery'='true' then '재시도 대기' else '수집 대기' end
        end as state,
        case when source='at' then params->>'date'
             when source='kamis' then concat_ws(' · ', params->>'kind', params->>'item', params->>'from', params->>'to')
             when source='china-article' then sort_key
             when source='china-list' then concat(params->>'page','쪽')
             when source='china-reparse' then concat('문서 ',coalesce(params->>'after','0'),' 이후') end as target,
        case when last_error like '%HTTP 504%' then '게이트웨이 시간 초과'
             when last_error ilike '%timeout%' or last_error ilike '%timed out%' then '시간 초과'
             when last_error like '%HTTP 5%' then '외부 서버 오류'
             when last_error like '%HTTP 429%' then '호출 제한'
             when last_error ilike '%empty%' or last_error ilike '%incomplete%' then '응답 누락'
             when last_error is not null then '기타 오류' end as reason
      from public.collect_jobs
      where status in ('pending','running','failed')
        and source in ('at','kamis','china-list','china-article','china-reparse')
        and (p_status='' or status=p_status) and (p_source='' or source=p_source)
      union all
      select target||method,source,'recovered',0,added,observed_at,observed_at,'복구 확인',target,
        case when method='kamis_web' then 'KAMIS 공식 웹' when source='at' then 'aT 정산 32개 시장' else 'KAMIS API' end
      from collector_private.recovered_prices where p_status='recovered' and (p_source='' or source=p_source)
  ), page as (
      select * from items order by updated_at desc, source, job_key
      limit p_limit + 1 offset p_offset
  ), visible as (
      select * from page order by updated_at desc, source, job_key limit p_limit
  )
  select jsonb_build_object(
    'jobs', coalesce(jsonb_agg(to_jsonb(v) - 'job_key' order by updated_at desc, source, job_key), '[]'::jsonb),
    'has_more', (select count(*) > p_limit from page),
    'at_public', coalesce((select jsonb_agg(to_jsonb(t) order by trade_date desc) from (
      select b.trade_date,b.markets,jsonb_array_length(b.observations) as rows
        from public.at_public_days b
        where not exists(select 1 from public.at_days a where a.trade_date=b.trade_date and a.complete and a.row_count>0)
        order by b.trade_date desc limit 7
    ) t),'[]'::jsonb)
  ) into result from visible v;
  return result;
end;
$$;
revoke all on function collector_private.admin_jobs(text,text,int,int) from public, anon, authenticated;
grant execute on function collector_private.admin_jobs(text,text,int,int) to authenticated;
