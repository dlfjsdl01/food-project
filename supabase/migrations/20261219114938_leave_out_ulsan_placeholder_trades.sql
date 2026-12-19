-- Ulsan (380201) delivered the same peeled-garlic row on 87 days from 2026-05-02
-- to 2026-12-03: 46,800 kg for 2,340,000 won, or 50 won/kg, when garlic sold for
-- about 6,000. At around two fifths of the country's volume on such a day, it
-- pulled the average down to as little as 2,310. The rows stay in at_trades as
-- delivered; only the daily figures leave them out.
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
    end as kg_factor
  from public.at_trades t
  where t.item_group is not null
)
select
  trade_date,
  item_group,
  origin_group,
  sum(total_qty * kg_factor) as volume_kg,
  sum(total_price) as value_krw,
  min(low_price / nullif(unit_qty * kg_factor, 0)) as min_krw_per_kg,
  max(high_price / nullif(unit_qty * kg_factor, 0)) as max_krw_per_kg,
  count(*) as row_count
from rows
where kg_factor is not null and total_qty > 0
  and (market_code = '380201' and item_group = '깐마늘' and total_price = total_qty * kg_factor * 50) is not true
group by trade_date, item_group, origin_group;
comment on view public.at_daily is 'Volume-weighted garlic settlement prices per day, item group and origin; rows whose unit is not convertible to kg and Ulsan''s repeated 50-won/kg rows are left out.';
