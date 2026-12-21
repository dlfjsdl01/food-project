-- Local database only. All queue fixtures roll back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(1);
-- Isolate the test data in this transaction. Never run on a linked database.
update public.collect_jobs set status='done' where status <> 'done';
insert into public.collect_jobs(job_key,source,lane,status,updated_at,params,last_error,attempts)
select 'test-at-'||i,'at','datagokr','failed',now()-i*interval '1 minute',
jsonb_build_object('date', (date '2026-12-21'-i)::text,'url','https://hidden.test/unavailable'), 'HTTP 500 hidden.test',6
from generate_series(1,125) i;
insert into public.collect_jobs(job_key,source,lane,status,params) values
('test-kamis','kamis','datagokr','running','{"kind":"retail","item":"258","from":"2026-12-01","to":"2026-12-20"}'),
('test-old','china-list','china','pending','{"page":220}'),
('test-finished','china-list','china','done','{"page":221}'),
('test-unrelated','fx','datagokr','failed','{}');
insert into public.at_trades(trade_date,market_code,row_no,item_name)
select date '1999-01-01','test-market-'||i,1,'마늘' from generate_series(1,32) i;
insert into public.at_market_days(trade_date,market_code,row_count,fetched_at)
select date '1999-01-01', 'test-market-' || i, 1, timestamptz '1999-01-02 00:00:00+00'
from generate_series(1,32) i;
insert into public.collect_jobs(job_key,source,lane,status,params,finished_at)
values ('test-recovered-at','at','datagokr','done','{"date":"1999-01-01","recovery":true}',now());
-- A market day with no trades, a successful job over an existing price, and
-- replaying the same web observations must not inflate the recovered results.
insert into public.at_market_days(trade_date,market_code,row_count,fetched_at)
select date '1999-01-02','test-market-'||i,0,now() from generate_series(1,32) i;
insert into public.kamis_prices(survey_date,kind,item_code,item_name,variety_name,grade_name,market_code,market_name,price)
values ('1999-01-03','retail','258','마늘','깐마늘','상품','X','시장',100);
insert into public.collect_jobs(job_key,source,lane,status,params) values
('test-old-kamis','kamis','datagokr','done','{"kind":"retail","item":"258","from":"1999-01-03","to":"1999-01-04","recovery":true}');
insert into public.kamis_prices(survey_date,kind,item_code,item_name,variety_name,grade_name,market_code,market_name,price,price_origin)
select '1999-01-04','retail','258','마늘','깐마늘','상품','X','시장',100,'kamis_web' from generate_series(1,2)
on conflict do nothing;
do $$begin
if has_table_privilege('authenticated','public.at_public_days','select') or has_function_privilege('authenticated','public.claim_at_public()','execute') then raise exception 'aT data exposed'; end if;
if has_table_privilege('authenticated','collector_private.recovered_prices','select') then raise exception 'raw history exposed'; end if;
if has_function_privilege('authenticated','public.claim_kamis_public()','execute') then raise exception 'public reservation'; end if;
if has_function_privilege('anon','public.collector_admin_jobs(text,text,integer,integer)','execute') then raise exception 'anon allowed'; end if;
end$$;
set local role authenticated;
do $$begin
begin perform public.collector_admin_jobs('','',0,100); raise exception 'non-admin allowed'; exception when insufficient_privilege then null; end;
end$$;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000000a","app_metadata":{"role":"admin"}}';
do $$declare v jsonb; w jsonb; begin
v:=public.collector_admin_jobs('failed','at',0,100);
w:=public.collector_admin_jobs('failed','at',100,100);
if jsonb_array_length(v->'jobs')<>100 or (v->>'has_more')::boolean is not true or jsonb_array_length(w->'jobs')<>25 or (w->>'has_more')::boolean is not false then raise exception 'pagination';end if;
if v::text ~ 'hidden.test|last_error|params|job_key' or v#>>'{jobs,0,reason}' <> '외부 서버 오류' then raise exception 'redaction';end if;
if v#>>'{jobs,99,target}'=w#>>'{jobs,0,target}' then raise exception 'page overlap';end if;
if jsonb_array_length(public.collector_admin_jobs('running','kamis',0,100)->'jobs')<>1 or jsonb_array_length(public.collector_admin_jobs('pending','china-list',0,100)->'jobs')<>1 then raise exception 'filters';end if;
if jsonb_array_length(public.collector_admin_jobs('failed','',100,100)->'jobs')<>25 then raise exception 'unrelated source';end if;
if jsonb_array_length(public.collector_admin_jobs('','',100,100)->'jobs')<>27 then raise exception 'total';end if;
if jsonb_array_length(public.collector_admin_jobs('recovered','at',0,100)->'jobs')<>1 or
   public.collector_admin_jobs('recovered','at',0,100)#>>'{jobs,0,state}' <> '복구 확인' then raise exception 'recovery state';end if;
v:=public.collector_admin_jobs('recovered','kamis',0,100);
if jsonb_array_length(v->'jobs')<>1 or v#>>'{jobs,0,confirmed_rows}' <> '1' or v#>>'{jobs,0,reason}' <> 'KAMIS 공식 웹'
   or v#>>'{jobs,0,target}' not like '1999-01-04%' then raise exception 'false recovery %',v; end if;
begin perform public.collector_admin_jobs('pending','unknown',0,100); raise exception 'invalid source';exception when invalid_parameter_value then null;end;
begin perform public.collector_admin_jobs('','',0,101); raise exception 'large limit';exception when invalid_parameter_value then null;end;
begin perform public.collector_admin_jobs('','',0,null); raise exception 'null limit';exception when invalid_parameter_value then null;end;
if jsonb_array_length(public.collector_admin_status()->'sources')<>3 then raise exception 'old API mismatch'; end if;
end$$;
reset role;
-- Exercise the real candidate views and claims, preserving a partially collected date.
do $$declare d date := (now() at time zone 'Asia/Seoul')::date-3; a date; b date; k text; begin
  insert into public.collect_jobs(job_key,source,lane,status,sort_key,params,last_error,updated_at,run_after) values
    ('at:'||d,'at','datagokr','failed',d::text,jsonb_build_object('date',d,'next',9),'HTTP 504',now()-interval '30 minutes',now()-interval '1 minute'),
    ('kamis:retail:258:recent','kamis','datagokr','failed','',jsonb_build_object('kind','retail','item','258','from',d,'to',d),'timeout',now(),now()+interval '1 hour');
  if not exists(select 1 from public.collector_recovery_jobs where job_key='at:'||d) then raise exception 'missing recent retry'; end if;
  a:=public.claim_at_public(); b:=public.claim_at_public();
  if a is null or a=b then raise exception 'aT double claim'; end if;
  a:=public.claim_kamis_public(); b:=public.claim_kamis_public();
  if a is null or a=b or extract(isodow from a)>5 then raise exception 'KAMIS double claim'; end if;
  perform public.enqueue_collect_jobs(jsonb_build_array(jsonb_build_object('job_key','at:'||d,'source','at','lane','datagokr',
    'priority',10,'sort_key',d,'params',jsonb_build_object('date',d))),true);
  if exists(select 1 from public.claim_collect_job('datagokr')) then raise exception 'ignored outage cooldown'; end if;
  update public.collect_jobs set updated_at=now()-interval '1 hour' where job_key like 'test-at-%';
  select job_key into k from public.claim_collect_job('datagokr');
  if k is distinct from 'at:'||d or (select params->>'next' from public.collect_jobs where job_key=k) is distinct from '9'
    then raise exception 'cursor/priority %',k; end if;
end$$;
select pass('관리자 조회 권한과 필터, 오래된 실패 작업, 비공개 정보 제외');
select * from finish();
rollback;
