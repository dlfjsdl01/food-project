-- Run with `supabase test db` against the local database. Everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(11);

-- 1999: before anything the collector stores
insert into public.at_trades
  (trade_date, market_code, row_no, market_name, item_name, item_group, origin_group, unit_qty, unit_name, total_qty, total_price, low_price, high_price)
values
  ('1999-01-04', '380201', 1, '울산', '깐마늘 대서', '깐마늘', '국산', 20, 'kg', 46800, 2340000, 1000, 1000),
  ('1999-01-04', '380201', 2, '울산', '깐마늘 대서', '깐마늘', '국산', 20, 'kg', 100, 700000, 140000, 140000),
  ('1999-01-04', '110001', 1, '서울가락', '깐마늘 대서', '깐마늘', '국산', 20, 'kg', 300, 1800000, 100000, 130000),
  -- the same price elsewhere, or for another item, is not the repeated row
  ('1999-01-05', '110001', 1, '서울가락', '깐마늘 대서', '깐마늘', '국산', 20, 'kg', 10, 500, 1000, 1000),
  ('1999-01-05', '380201', 1, '울산', '통마늘', '통마늘 (난지형)', '국산', 20, 'kg', 10, 500, 1000, 1000),
  -- a day with nothing but the repeated row has no price
  ('1999-01-06', '380201', 1, '울산', '깐마늘 대서', '깐마늘', '국산', 20, 'kg', 46800, 2340000, 1000, 1000);

select is((select value_krw / volume_kg from public.at_daily where trade_date = '1999-01-04'), 6250::numeric, 'the day''s average leaves out Ulsan''s 50-won row');
select is((select volume_kg from public.at_daily where trade_date = '1999-01-04'), 400::numeric, 'and so does its volume');
select is((select min_krw_per_kg from public.at_daily where trade_date = '1999-01-04'), 5000::numeric, 'and its lowest price');
select is((select count(*) from public.at_daily where trade_date = '1999-01-05'), 2::bigint, 'other markets and items keep their rows');
select is((select count(*) from public.at_daily where trade_date = '1999-01-06'), 0::bigint, 'a day with only that row has no price');
select is((select count(*) from public.at_trades where trade_date between '1999-01-04' and '1999-01-06'), 6::bigint, 'the delivered rows stay as they are');

-- 대전오정's three rows with 20 times the quantity; the days' own rows make way until the rollback
delete from public.at_trades where trade_date in ('2026-04-27', '2026-06-16');
insert into public.at_trades
  (trade_date, market_code, row_no, market_name, item_name, item_group, origin_group, unit_qty, unit_name, total_qty, total_price, avg_price, low_price, high_price)
values
  ('2026-04-27', '250001', 1, '대전오정', '깐마늘 대서', '깐마늘', '국산', 20, 'kg', 120000, 34250000, 5708.333, 5400, 6200),
  ('2026-06-16', '250001', 1, '대전오정', '깐마늘 한지', '깐마늘', '국산', 20, 'kg', 20000, 6000000, 6000, 6000, 6000),
  ('2026-06-16', '250001', 2, '대전오정', '깐마늘 한지', '깐마늘', '국산', 20, 'kg', 20000, 5900000, 5866.667, 5700, 6000),
  -- priced per 20 kg pack, as most rows are
  ('2026-06-16', '250001', 3, '대전오정', '깐마늘 대서', '깐마늘', '국산', 20, 'kg', 4000, 27400000, 135000, 125000, 145000),
  -- another day keeps the quantity it came with
  ('1999-01-07', '250001', 1, '대전오정', '깐마늘 대서', '깐마늘', '국산', 20, 'kg', 2400, 1200000, 10000, 10000, 10000);

select is((select volume_kg from public.at_daily where trade_date = '2026-04-27'), 6000::numeric, '120,000 kg priced per kg is 6,000 kg');
select is((select min_krw_per_kg || '~' || max_krw_per_kg from public.at_daily where trade_date = '2026-04-27'), '5400.0000000000000000~6200.0000000000000000', 'and its prices are already per kg');
select is((select round(value_krw / volume_kg) from public.at_daily where trade_date = '2026-06-16'), 6550::numeric, 'a row priced per pack on the same day counts in full');
select is((select max_krw_per_kg from public.at_daily where trade_date = '2026-06-16'), 7250::numeric, 'and keeps its price per pack');
select is((select volume_kg from public.at_daily where trade_date = '1999-01-07'), 2400::numeric, 'other days keep their quantity');

select * from finish();
rollback;
