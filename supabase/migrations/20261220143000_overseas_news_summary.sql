-- No publisher body or provider key is stored here. Existing canonical_url is unique.
alter table public.supply_news
  add column translated_title text check(length(translated_title) between 1 and 300),
  add column summary_lines text[] check(cardinality(summary_lines)=3),
  add column numeric_facts text[] check(cardinality(numeric_facts)<=5),
  add column translated_excerpt text check(length(translated_excerpt)<=1300),
  add column market_impact text check(length(market_impact)<=240),
  add column summary_status text not null default 'waiting'
    check(summary_status in ('waiting','retry','ready','title_only','edited','review')),
  add column summarized_at timestamptz;
-- news_change already restricts writes to app_metadata.role=admin.
grant update(translated_title,summary_lines,numeric_facts,translated_excerpt,market_impact,summary_status)
 on public.supply_news to authenticated;

-- Short-lived, single-use capabilities. Never expose the queue or a reusable service key.
create table public.news_ai_queue (
 news_id uuid primary key references public.supply_news on delete cascade,
 ticket uuid unique, receipt uuid unique, expires_at timestamptz,
 attempts int not null default 0, retry_at timestamptz not null default now()
);
alter table public.news_ai_queue enable row level security;
revoke all on public.news_ai_queue from public,anon,authenticated,service_role;

create function public.reserve_news_translation() returns uuid
language plpgsql security definer set search_path='' as $$
declare
 d date := (now() at time zone 'UTC')::date;
 picked uuid;
 token uuid := gen_random_uuid();
begin
 perform pg_advisory_xact_lock(hashtext('reserve_news_translation'));
 -- Limit all attempts including failures. Workers Free resets at midnight UTC.
 if exists(select 1 from public.api_usage where api='foreign-news' and day=d and calls>=6)
   or exists(select 1 from public.news_ai_queue where expires_at>now()) then return null; end if;
 select n.id into picked from public.supply_news n
 left join public.news_ai_queue q on q.news_id=n.id
 where n.country<>'한국' and n.status='published'
   and n.published_at<=(now() at time zone 'Asia/Seoul')::date
   and n.summary_status in ('waiting','retry') and (q.retry_at is null or q.retry_at<=now())
   and (n.feed in ('vietnam','china') or (n.feed is null and n.title !~ '[가-힣]'))
 order by n.published_at desc,n.id limit 1 for update of n skip locked;
 if picked is null then return null; end if;
 insert into public.api_usage as a(api,day,calls) values('foreign-news',d,1)
   on conflict(api,day) do update set calls=a.calls+1;
 insert into public.news_ai_queue(news_id,ticket,expires_at,retry_at,attempts)
   values(picked,token,now()+interval '2 minutes',now()+interval '15 minutes',1)
   on conflict(news_id) do update set ticket=excluded.ticket,receipt=null,expires_at=excluded.expires_at,
     retry_at=excluded.retry_at,attempts=public.news_ai_queue.attempts+1;
 return token;
end $$;
revoke all on function public.reserve_news_translation() from public,anon,authenticated,service_role;

create function public.take_news_translation(p_ticket uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare got public.news_ai_queue; result jsonb;
begin
 update public.news_ai_queue set receipt=gen_random_uuid(),ticket=null
 where ticket=p_ticket and expires_at>now() returning * into got;
 if not found then return null; end if;
 select jsonb_build_object('receipt',got.receipt,'title',n.title,'country',n.country,'feed',n.feed,
   'url',case when n.feed='vietnam' then n.canonical_url end,'attempt',got.attempts)
 into result from public.supply_news n where n.id=got.news_id and n.status='published'
 and n.summary_status in ('waiting','retry') and n.country<>'한국'
 and n.published_at<=(now() at time zone 'Asia/Seoul')::date;
 return result;
end $$;

create function public.finish_news_translation(p_receipt uuid,p_state text,p_result jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 job public.news_ai_queue;
 d date := (now() at time zone 'UTC')::date;
begin
 if p_state is null or p_state not in ('ready','title_only','retry','exhausted','review') then return false; end if;
 update public.news_ai_queue set receipt=null,expires_at=null,
   retry_at=case when p_state='exhausted' then ((d+1)::timestamp at time zone 'UTC')
     else now()+interval '15 minutes' end,
   attempts=case when p_state='exhausted' then greatest(0,attempts-1) else attempts end
 where receipt=p_receipt and expires_at>now() returning * into job;
 if not found then return false; end if;
 if p_state='exhausted' then
   update public.api_usage set calls=6 where api='foreign-news' and day=d;
   p_state:='retry';
 elsif p_state='retry' and job.attempts>=3 then p_state:='review'; end if;
 update public.supply_news set
   translated_title=coalesce(p_result->>'translatedTitle',translated_title),
   summary_lines=case when p_state='ready' then array(select jsonb_array_elements_text(p_result->'lines')) end,
   numeric_facts=case when p_state='ready' then array(select jsonb_array_elements_text(p_result->'numbers')) end,
   translated_excerpt=case when p_state='ready' then p_result->>'excerpt' end,
   market_impact=case when p_state='ready' then p_result->>'marketImpact' end,
   summary_status=p_state,summarized_at=now()
 where id=job.news_id and status='published' and summary_status in ('waiting','retry');
 return found;
end $$;
revoke all on function public.take_news_translation(uuid), public.finish_news_translation(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.take_news_translation(uuid), public.finish_news_translation(uuid,text,jsonb) to anon;

-- Install the cron job only after the matching production deployment is ready.
create function public.dispatch_news_translation() returns bigint
language plpgsql security definer set search_path='' as $$
declare t uuid := public.reserve_news_translation();
begin
 if t is null then return null; end if;
 return net.http_post(url:='https://food-project-drab-nu.vercel.app/api/news/translate',
   headers:='{"Content-Type":"application/json"}'::jsonb, body:=jsonb_build_object('ticket',t),
   timeout_milliseconds:=60000);
end $$;
revoke all on function public.dispatch_news_translation() from public,anon,authenticated,service_role;
grant execute on function public.dispatch_news_translation() to postgres;
