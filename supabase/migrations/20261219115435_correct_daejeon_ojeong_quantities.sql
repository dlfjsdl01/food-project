-- Three peeled-garlic rows of 대전오정 (250001), one on 2026-04-27 and two on
-- 2026-06-16, are in 20 kg packs but priced per kg, and their quantity is 20 times
-- what their amount pays for: 120,000 kg for 34,250,000 won at 5,708 won/kg is
-- 6,000 kg. They pulled those days down to 2,311 and 3,892. The rows stay in
-- at_trades as delivered; the daily figures count a twentieth of the quantity.
-- The rest of the view is as in 20261219114938.
create or replace view public.at_daily with (security_invoker = true) as
with rows as (
  select
    t.*,
    case lower(t.unit_name)
      when 'kg' then 1::numeric
      when 'g' then 0.001::numeric
      when 'ton(m/t)' then 1000::numeric
      when '톤' then 1000::numeric
      when 'ton' then 1000::numeric
    end as kg_factor,
    (t.market_code = '250001' and t.trade_date in ('2026-04-27', '2026-06-16') and t.item_group = '깐마늘'
      and t.unit_qty = 20 and t.avg_price < 10000) is true as priced_per_kg
  from public.at_trades t
  where t.item_group is not null
)
select
  trade_date,
  item_group,
  origin_group,
  sum(case when priced_per_kg then total_qty / unit_qty else total_qty end * kg_factor) as volume_kg,
  sum(total_price) as value_krw,
  min(low_price / nullif(case when priced_per_kg then 1 else unit_qty end * kg_factor, 0)) as min_krw_per_kg,
  max(high_price / nullif(case when priced_per_kg then 1 else unit_qty end * kg_factor, 0)) as max_krw_per_kg,
  count(*) as row_count
from rows
where kg_factor is not null and total_qty > 0
  and (market_code = '380201' and item_group = '깐마늘' and total_price = total_qty * kg_factor * 50) is not true
group by trade_date, item_group, origin_group;
comment on view public.at_daily is 'Volume-weighted garlic settlement prices per day, item group and origin; rows whose unit is not convertible to kg and Ulsan''s repeated 50-won/kg rows are left out, and three 대전오정 rows count a twentieth of their quantity.';
