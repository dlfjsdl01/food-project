-- Isolated test database only.
begin;
create extension if not exists pgtap with schema extensions;
set search_path=public, extensions;
select plan(32);
insert into auth.users(id,email) values ('00000000-0000-4000-8000-00000000000a','a@example.test'),('00000000-0000-4000-8000-00000000000b','b@example.test');
set local role anon;
select throws_ok($$select * from public.supply_news$$,'42501',null,'anonymous cannot read');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-00000000000a","app_metadata":{"role":"admin"}}',true);
select lives_ok($$insert into public.supply_news(title,canonical_url,source,country,category,stage,published_at,status)
 values ('관리자 입력','https://news.test/a','test','한국','수입','계획',current_date,'published')$$,'admin creates');
select lives_ok($$insert into public.news_notes select id,'private' from public.supply_news where canonical_url='https://news.test/a'$$,'admin notes');
select lives_ok($$insert into public.news_briefs(window_days,signature) values(7,'test')$$,'reserves a single digest');
select throws_ok($$insert into public.news_briefs(window_days,signature) values(7,'test2')$$,'23505',null,'cannot reserve twice');
select lives_ok($$update public.news_briefs set picked='[1,0]' where window_days=7$$,'save picks');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-00000000000b","user_metadata":{"role":"admin"}}',true);
select is((select count(*) from public.news_notes),0::bigint,'notes never exposed');
select throws_ok($$select public.claim_news_feed()$$,'42501',null,'cannot claim');
select throws_ok($$insert into public.supply_news(title,canonical_url,source,country,category,stage,published_at,status)
 values ('fake','https://news.test/b','test','한국','수입','계획',current_date,'published')$$,'42501',null,'cannot publish');
select lives_ok($$insert into public.supply_news_favorites select auth.uid(),id from public.supply_news where canonical_url='https://news.test/a'$$,'favorite');
select is((select count(*) from public.supply_news_favorites),1::bigint,'own favorite');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-00000000000a","app_metadata":{"role":"admin"}}',true);
select is((select count(*) from public.supply_news_favorites),0::bigint,'other account favorite hidden');
select lives_ok($$update public.supply_news set status='hidden' where canonical_url='https://news.test/a'$$,'admin hides');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-00000000000b"}',true);
select is((select count(*) from public.supply_news where canonical_url='https://news.test/a'),0::bigint,'hidden story excluded');
select throws_ok($$select * from public.news_ai_queue$$,'42501',null,'queue is not readable');
select throws_ok($$select public.reserve_news_translation()$$,'42501',null,'only cron reserves');
select throws_ok($$select public.dispatch_news_translation()$$,'42501',null,'only cron dispatches');
reset role;
insert into public.supply_news(title,source,country,feed,category,stage,published_at,status,canonical_url)
 values ('Thu hoạch tỏi','official','베트남','vietnam','수확','발표',current_date,'published','https://vn.test/c');
select set_config('tests.ticket',public.reserve_news_translation()::text,true);
select ok(current_setting('tests.ticket')<>'','ticket issued');
select is(public.reserve_news_translation(),null::uuid,'no duplicate reservation');
set local role anon;
select is(public.take_news_translation(gen_random_uuid()),null::jsonb,'fake token rejected');
select set_config('tests.rcpt',public.take_news_translation(current_setting('tests.ticket')::uuid)->>'receipt',true);
select ok(current_setting('tests.rcpt')<>'','valid claim');
select is(public.take_news_translation(current_setting('tests.ticket')::uuid),null::jsonb,'ticket spent');
select is(public.finish_news_translation(current_setting('tests.rcpt')::uuid,'ready',
 '{"translatedTitle":"리선 마늘","lines":["첫째","둘째","셋째"],"numbers":[]}'::jsonb),true,'saves');
select is(public.finish_news_translation(current_setting('tests.rcpt')::uuid,'retry',null),false,'receipt spent');
reset role;
select is(public.reserve_news_translation(),null::uuid,'ready articles stay cached');
select is((select count(*) from public.news_feeds where id in ('rda-press','rda-local','amnews')),3::bigint,'fixed feeds exist');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-00000000000a","app_metadata":{"role":"admin"}}',true);
select lives_ok($$insert into public.supply_news(title,canonical_url,source,country,category,stage,published_at,status)
 values ('마늘 재배 기술','https://news.test/topic','test','한국','기술','보도',current_date,'published')$$,'admin can add an extended topic');
update public.supply_news set category='지역산업' where canonical_url='https://news.test/topic';
select is((select category from public.supply_news where canonical_url='https://news.test/topic'),'지역산업','admin can retag');
select throws_ok($$update public.supply_news set category='unknown' where canonical_url='https://news.test/topic'$$,'23514',null,'unknown topics rejected');
reset role;
insert into public.supply_news(title,source,country,feed,category,stage,published_at,status,canonical_url)
 values ('Tỏi','official','베트남','vietnam','수확','발표',current_date,'published','https://vn.test/d');
select set_config('tests.rcpt',public.take_news_translation(public.reserve_news_translation())->>'receipt',true);
select ok(public.finish_news_translation(current_setting('tests.rcpt')::uuid,'exhausted',null),'exhaustion recorded');
select is((select calls from public.api_usage where api='foreign-news' and day=(now() at time zone 'UTC')::date),6,'stops until reset');
update public.news_ai_queue set retry_at=now();
select is(public.reserve_news_translation(),null::uuid,'no attempts over the daily cap');
select * from finish();
rollback;
