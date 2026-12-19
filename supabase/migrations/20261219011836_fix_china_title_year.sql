-- 大蒜网 went on writing the old year in its titles for weeks after New Year, so
-- the prices of 1–18 January 2025 were stored a year early. The post time says
-- which year is meant; the collector now reads it the same way (settleYear).

update public.china_grade_prices p
   set price_date = (a.price_date + interval '1 year')::date
  from public.china_articles a
 where a.article_id = p.article_id
   and abs((a.published_at at time zone 'Asia/Shanghai')::date - (a.price_date + interval '1 year')::date) <= 7;

update public.china_articles a
   set price_date = (a.price_date + interval '1 year')::date
 where abs((a.published_at at time zone 'Asia/Shanghai')::date - (a.price_date + interval '1 year')::date) <= 7;

-- Titles of 29 February to 3 March 2024 said 2023, which ended the walk through
-- the history four days early. Walk on from the page where it stopped. A database
-- that has not walked that far yet gets there by itself.
insert into public.collect_jobs (job_key, source, lane, params, priority, sort_key)
select 'china-history:436:title-year', 'china-list', 'dasuan', '{"page": 436, "backfill": true}'::jsonb, j.priority, j.sort_key
  from public.collect_jobs j
 where j.job_key = 'china-history:436' and j.status = 'done'
on conflict (job_key) do nothing;
