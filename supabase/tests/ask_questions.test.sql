-- Run with `supabase test db` against the local database. Everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(26);

delete from public.ask_questions; -- counts below start from nothing; rolled back
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-00000000000a', 'ask-a@garlic.test', '{"role":"admin"}'),
  ('00000000-0000-4000-8000-00000000000b', 'ask-b@garlic.test', '{}');

create function pg_temp.be(who text) returns void language sql as $$
  select set_config('request.jwt.claims', case when who is null then '' else json_build_object(
    'sub', '00000000-0000-4000-8000-00000000000' || who,
    'role', 'authenticated',
    'app_metadata', case when who = 'a' then json_build_object('role', 'admin') else '{}'::json end
  )::text end, true)
$$;

-- signed out
set local role anon;
select throws_ok($$select * from public.ask_questions$$, '42501', null, 'signed out: cannot read questions');
select throws_ok($$select public.ask_begin('x')$$, '42501', null, 'signed out: cannot ask');
select throws_ok($$insert into public.ask_fixed_feedback (question_key, feedback) values ('why', 'good')$$, '42501', null, 'signed out: cannot leave feedback');

-- one person
reset role;
select pg_temp.be('a');
set local role authenticated;
select ok((public.ask_begin('첫 질문') ->> 'id') is not null, 'a question gets an id');
select lives_ok($$select public.ask_finish((select max(id) from public.ask_questions), 'answered', '{"first":"답"}', '@cf/google/gemma-4-26b-a4b-it')$$, 'own question can be finished');
select is((select status || ':' || (answer ->> 'first') from public.ask_questions), 'answered:답', 'and keeps its answer');
select public.ask_finish((select max(id) from public.ask_questions), 'failed', null, '@cf/google/gemma-4-26b-a4b-it');
select is((select status from public.ask_questions), 'answered', 'a finished question is not finished again');
select lives_ok($$update public.ask_questions set feedback = 'bad'$$, 'feedback can be left');
select throws_ok($$update public.ask_questions set status = 'failed'$$, '42501', null, 'nothing else can be changed');
select throws_ok($$delete from public.ask_questions$$, '42501', null, 'nor deleted');
select throws_ok($$insert into public.ask_questions (user_id, question) values (auth.uid(), 'x')$$, '42501', null, 'nor added around the count');
select throws_ok($$select public.ask_begin(repeat('가', 201))$$, '23514', null, 'over 200 characters is refused');
select lives_ok($$insert into public.ask_fixed_feedback (question_key, feedback) values ('late:at', 'good')$$, 'feedback on a fixed question');
select throws_ok($$select * from public.ask_fixed_feedback$$, '42501', null, 'which nobody reads back');

-- another person
reset role;
select pg_temp.be('b');
set local role authenticated;
select is((select count(*) from public.ask_questions), 0::bigint, 'another person sees none of it');
select public.ask_finish((select max(id) from public.ask_questions), 'failed', null, 'm');
update public.ask_questions set feedback = 'good';
reset role;
select is((select feedback from public.ask_questions), 'bad', 'and changes none of it');
select throws_ok($$select public.ask_begin('non-admin')$$, '42501', null, 'non-admin cannot use the free pilot');

-- a person's 30; failed and abandoned questions do not count
delete from public.ask_questions;
insert into public.ask_questions (user_id, question, status) select '00000000-0000-4000-8000-00000000000a', 'q', 'answered' from generate_series(1, 29);
insert into public.ask_questions (user_id, question, status) select '00000000-0000-4000-8000-00000000000a', 'q', 'failed' from generate_series(1, 5);
select pg_temp.be('a');
select is(public.ask_limit(), null, '29 answered and 5 failed: one more may be asked');
update public.ask_questions set status = 'answered' where id = (select min(id) from public.ask_questions where status = 'failed');
select is(public.ask_begin('x') ->> 'limit', 'person', '30 answered: no more');
select pg_temp.be('b');
select is(public.ask_limit(), null, 'another person still may');

-- the company's 100, failed ones included, by Korean days
insert into public.ask_questions (user_id, question, status) select '00000000-0000-4000-8000-00000000000a', 'q', 'failed' from generate_series(1, 65);
select is(public.ask_limit(), null, '99 in the company');
insert into public.ask_questions (user_id, question, status) values ('00000000-0000-4000-8000-00000000000a', 'q', 'failed');
select is(public.ask_limit(), 'company', '100 in the company');
update public.ask_questions set asked_at = date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul' - interval '1 second';
select is(public.ask_limit(), null, 'a question before midnight in Korea is yesterday''s');

-- the AI's own daily use, by UTC days
insert into public.ask_questions (user_id, question, status) values ('00000000-0000-4000-8000-00000000000a', 'q', 'exhausted');
select is(public.ask_limit(), 'ai', 'the AI ran out today');
update public.ask_questions set asked_at = date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' - interval '1 second' where status = 'exhausted';
select is(public.ask_limit(), null, 'and starts again at 09:00 in Korea');

-- 90 days
update public.ask_questions set asked_at = now() - interval '91 days' where id = (select min(id) from public.ask_questions);
do $$ begin execute (select command from cron.job where jobname = 'ask-retention'); end $$;
select is((select count(*) from public.ask_questions where asked_at < now() - interval '90 days'), 0::bigint, 'questions older than 90 days are deleted');

select * from finish();
rollback;
