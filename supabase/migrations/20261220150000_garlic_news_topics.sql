-- Keep existing topics and moderation history. Briefing eligibility follows the current topic.
alter table public.supply_news drop constraint if exists supply_news_category_check;
alter table public.supply_news
  add constraint supply_news_category_check check (category in (
    '수급','가격','정책','날씨','수확','재고','수입',
    '재배','품종','병해충','기술','가공','소비','건강 연구','축제','지역산업'
  ));

insert into public.news_feeds (id) values
  ('rda-press'), ('rda-local'), ('amnews')
on conflict (id) do nothing;
