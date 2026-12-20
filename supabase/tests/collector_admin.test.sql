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
do $$begin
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
begin perform public.collector_admin_jobs('pending','unknown',0,100); raise exception 'invalid source';exception when invalid_parameter_value then null;end;
begin perform public.collector_admin_jobs('','',0,101); raise exception 'large limit';exception when invalid_parameter_value then null;end;
begin perform public.collector_admin_jobs('','',0,null); raise exception 'null limit';exception when invalid_parameter_value then null;end;
if jsonb_array_length(public.collector_admin_status()->'sources')<>3 then raise exception 'old API mismatch'; end if;
end$$;
reset role;
select pass('관리자 조회 권한과 필터, 오래된 실패 작업, 비공개 정보 제외');
select * from finish();
rollback;
