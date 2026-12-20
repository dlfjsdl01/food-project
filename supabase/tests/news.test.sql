-- Isolated test database only.
begin;
create extension if not exists pgtap with schema extensions;
set search_path=public, extensions;
select plan(14);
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
reset role;
select * from finish();
rollback;
