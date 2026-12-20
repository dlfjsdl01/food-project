-- Read-only, redacted pagination for the admin queue. Raw params and URLs stay private.
create schema if not exists collector_private;
revoke all on schema collector_private from public, anon;
grant usage on schema collector_private to authenticated;

create function collector_private.admin_jobs(
  p_status text default '', p_source text default '', p_offset int default 0, p_limit int default 100
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise insufficient_privilege using message = 'admin role required';
  end if;
  if p_status is null or p_source is null or p_offset is null or p_limit is null or
     p_status not in ('', 'pending', 'running', 'failed') or
     p_source not in ('', 'at', 'kamis', 'china-list', 'china-article', 'china-reparse') or
     p_offset < 0 or p_limit < 1 or p_limit > 100 then
    raise invalid_parameter_value using message = 'invalid collector filter';
  end if;
  with page as (
      select job_key, source, status, attempts, run_after, updated_at,
        case when source='at' then params->>'date'
             when source='kamis' then concat_ws(' · ', params->>'kind', params->>'item', params->>'from', params->>'to')
             when source='china-article' then sort_key
             when source='china-list' then concat(params->>'page','쪽')
             when source='china-reparse' then concat('문서 ',coalesce(params->>'after','0'),' 이후') end as target,
        case when last_error ilike '%timeout%' or last_error ilike '%timed out%' then '시간 초과'
             when last_error like '%HTTP 5%' then '외부 서버 오류'
             when last_error like '%HTTP 429%' then '호출 제한'
             when last_error ilike '%empty%' or last_error ilike '%incomplete%' then '응답 누락'
             when last_error is not null then '기타 오류' end as reason
      from public.collect_jobs
      where status in ('pending','running','failed')
        and source in ('at','kamis','china-list','china-article','china-reparse')
        and (p_status='' or status=p_status) and (p_source='' or source=p_source)
      order by updated_at desc, source, job_key
      limit p_limit + 1 offset p_offset
  ), visible as (
      select * from page order by updated_at desc, source, job_key limit p_limit
  )
  select jsonb_build_object(
    'jobs', coalesce(jsonb_agg(to_jsonb(v) - 'job_key' order by updated_at desc, source, job_key), '[]'::jsonb),
    'has_more', (select count(*) > p_limit from page)
  ) into result from visible v;
  return result;
end;
$$;
revoke all on function collector_private.admin_jobs(text,text,int,int) from public, anon, authenticated;
grant execute on function collector_private.admin_jobs(text,text,int,int) to authenticated;

create function public.collector_admin_jobs(
  p_status text default '', p_source text default '', p_offset int default 0, p_limit int default 100
) returns jsonb language sql stable security invoker set search_path = '' as $$
  select collector_private.admin_jobs(p_status,p_source,p_offset,p_limit);
$$;
revoke all on function public.collector_admin_jobs(text,text,int,int) from public, anon, authenticated;
grant execute on function public.collector_admin_jobs(text,text,int,int) to authenticated;
