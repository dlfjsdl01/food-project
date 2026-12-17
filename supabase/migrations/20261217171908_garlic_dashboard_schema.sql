-- Garlic morning dashboard: storage for every collected source, read views,
-- the collector's job queue, and access rules.
--
-- Raw values are stored as each source delivered them (original units,
-- ranges, package sizes). Unit and currency conversions happen at read time,
-- in the views below or in the app, so they can be recomputed when exchange
-- rates or conversion rules change.
--
-- Access model: there is no self sign-up (docs/decisions/platform.md); every
-- authenticated user is a company member created by the owner, so data tables
-- are readable by any authenticated user. Only the collector (service role)
-- writes source data. Anonymous visitors get nothing.

-- ───────────────────────── China origin prices (大蒜网) ─────────────────────────

create table public.china_articles (
  article_id bigint primary key,
  region text not null,
  title text not null,
  price_date date not null,
  published_at timestamptz,
  url text not null,
  -- article body as plain-text lines, kept so prices can be re-parsed later
  body_text text not null,
  fetched_at timestamptz not null default now()
);
comment on table public.china_articles is '大蒜网 daily origin price articles, one per region and day.';
create index china_articles_region_date_idx on public.china_articles (region, price_date desc);
create index china_articles_date_idx on public.china_articles (price_date desc);

create table public.china_grade_prices (
  price_date date not null,
  region text not null,
  grade text not null check (grade in ('mill', 'ybhj', 'hhj', 'zdhj', 'ls')),
  -- yuan per jin (元/斤), as posted
  low numeric not null,
  high numeric not null,
  article_id bigint not null references public.china_articles (article_id) on delete cascade,
  section text,
  storage text,
  raw_name text not null,
  raw_line text not null,
  primary key (price_date, region, grade)
);
comment on table public.china_grade_prices is 'Grade prices picked from each article (元/斤 low–high as posted).';
create index china_grade_prices_region_grade_idx on public.china_grade_prices (region, grade, price_date desc);

-- ───────────────────────── aT wholesale market settlements ─────────────────────────

create table public.at_trades (
  trade_date date not null,
  market_code text not null,
  row_no int not null,
  market_name text,
  item_code text,
  item_name text not null,
  grade_name text,
  origin_code text,
  origin_name text,
  unit_qty numeric,
  unit_name text,
  package_name text,
  total_qty numeric,
  total_price numeric,
  avg_price numeric,
  low_price numeric,
  high_price numeric,
  trade_kind text,
  corp_code text,
  -- grouping derived by the collector from item_name / origin_code
  item_group text,
  origin_group text check (origin_group in ('국산', '수입')),
  primary key (trade_date, market_code, row_no)
);
comment on table public.at_trades is 'aT nationwide wholesale market settlement rows for garlic (12/09), as delivered.';
create index at_trades_date_idx on public.at_trades (trade_date desc);

-- Markets fetched per day, including markets that returned no garlic rows,
-- so a day with no trades can be told apart from a day not yet collected.
create table public.at_market_days (
  trade_date date not null,
  market_code text not null,
  row_count int not null,
  fetched_at timestamptz not null default now(),
  primary key (trade_date, market_code)
);

-- One row per collected day. A day counts as complete once every market was
-- fetched after it ended in Korea; a market fetched earlier still holds that
-- day's partial trades. All 32 markets (AT_MARKETS in catalog.ts) must be in,
-- except on a closed day, where the backfill stops after 서울가락 had nothing.
create view public.at_days with (security_invoker = true) as
select
  trade_date,
  count(*) as markets,
  sum(row_count) as row_count,
  max(fetched_at) as fetched_at,
  min(fetched_at) >= ((trade_date + 1)::timestamp at time zone 'Asia/Seoul')
    and (count(*) >= 32 or sum(row_count) = 0) as complete
from public.at_market_days
group by trade_date;
comment on view public.at_days is 'Markets fetched and garlic rows found per aT settlement day.';

create view public.at_daily with (security_invoker = true) as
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
group by trade_date, item_group, origin_group;
comment on view public.at_daily is 'Volume-weighted garlic settlement prices per day, item group and origin; rows whose unit is not convertible to kg are left out.';

-- ───────────────────────── KAMIS (data.go.kr edition) ─────────────────────────

create table public.kamis_prices (
  survey_date date not null,
  kind text not null check (kind in ('wholesale', 'retail')),
  item_code text not null,
  item_name text not null,
  variety_name text not null,
  grade_name text not null,
  -- retail chains share a name across cities (C-유통 in 서울 and 대전), so the code is the key
  market_code text not null,
  market_name text not null,
  region_name text,
  unit text,
  unit_size numeric,
  price numeric not null,
  -- the source's own per-unit conversion (exmn_dd_cnvs_prc)
  converted_price numeric,
  primary key (survey_date, kind, item_code, variety_name, grade_name, market_code)
);
comment on table public.kamis_prices is 'KAMIS wholesale and retail survey prices per market, as published.';
create index kamis_prices_date_idx on public.kamis_prices (survey_date desc);

create view public.kamis_daily with (security_invoker = true) as
with rows as (
  select
    p.*,
    case when p.item_code = '258' then '' else p.variety_name end as row_variety,
    coalesce(
      p.price / nullif(p.unit_size * case lower(p.unit) when 'kg' then 1 when 'g' then 0.001 end, 0),
      p.converted_price
    ) as krw_per_kg
  from public.kamis_prices p
  where p.grade_name = '상품'
),
units as (
  select survey_date, kind, item_code, row_variety, unit, unit_size,
         row_number() over (partition by survey_date, kind, item_code, row_variety order by count(*) desc, unit_size) as rn
  from rows
  group by survey_date, kind, item_code, row_variety, unit, unit_size
)
select
  r.survey_date,
  r.kind,
  r.item_code,
  min(r.item_name) as item_name,
  r.row_variety,
  u.unit,
  u.unit_size,
  avg(r.price) filter (where r.unit is not distinct from u.unit and r.unit_size is not distinct from u.unit_size) as unit_price,
  avg(r.krw_per_kg) as krw_per_kg,
  count(*) as market_count
from rows r
join units u
  on u.survey_date = r.survey_date and u.kind = r.kind and u.item_code = r.item_code
 and u.row_variety = r.row_variety and u.rn = 1
group by r.survey_date, r.kind, r.item_code, r.row_variety, u.unit, u.unit_size;
comment on view public.kamis_daily is 'KAMIS 상품 prices averaged over the markets surveyed that day; unit_price is in the most common published unit.';

-- ───────────────────────── Customs (관세청) imports ─────────────────────────

create table public.customs_imports (
  ym text not null check (ym ~ '^\d{4}-\d{2}$'),
  hs_code text not null,
  country_code text not null,
  country_name text not null,
  weight_kg numeric not null,
  value_usd numeric not null,
  fetched_at timestamptz not null default now(),
  primary key (ym, hs_code, country_code)
);
comment on table public.customs_imports is 'Korean garlic imports by month, HS code and exporting country (CIF dollars).';
create index customs_imports_country_idx on public.customs_imports (country_code, hs_code, ym);

create table public.customs_totals (
  ym text not null check (ym ~ '^\d{4}-\d{2}$'),
  hs_code text not null,
  weight_kg numeric not null,
  value_usd numeric not null,
  fetched_at timestamptz not null default now(),
  primary key (ym, hs_code)
);
comment on table public.customs_totals is 'All-country import totals per month and HS code, used to confirm the per-country rows.';

create table public.customs_months (
  ym text primary key check (ym ~ '^\d{4}-\d{2}$'),
  confirmed boolean not null default false,
  checked_at timestamptz not null default now(),
  note text
);
comment on table public.customs_months is 'A month is confirmed once the per-country rows add up to the all-country totals for every HS code.';

-- ───────────────────────── Exchange rates (ECOS) ─────────────────────────

create table public.fx_rates (
  rate_date date not null,
  currency text not null check (currency in ('CNY', 'USD')),
  krw numeric not null,
  primary key (rate_date, currency)
);
comment on table public.fx_rates is 'Bank of Korea base rates (KRW per 1 CNY / 1 USD), statistic 731Y001.';

create view public.fx_monthly with (security_invoker = true) as
select to_char(rate_date, 'YYYY-MM') as ym, currency, avg(krw) as krw, count(*) as days
from public.fx_rates
group by 1, 2;

-- ───────────────────────── China supply-demand reports (manual) ─────────────────────────

create table public.china_supply_reports (
  id bigint generated always as identity primary key,
  -- the meeting month, 'YYYY-MM'; saving the same meeting again edits it
  meeting text not null unique check (meeting ~ '^\d{4}-\d{2}$'),
  published_on date not null,
  source_url text,
  planted_area numeric,        -- 만 무
  yield_per_mu numeric,        -- 톤/무
  production numeric,          -- 만 톤
  exports numeric,             -- 만 톤
  opening_stock numeric,       -- 만 톤
  closing_stock numeric,       -- 만 톤
  processing numeric,          -- 만 톤
  wholesale_price numeric,     -- 元/kg
  price_month text check (price_month is null or price_month ~ '^\d{4}-\d{2}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);
comment on table public.china_supply_reports is 'China garlic supply-demand balance sheets, typed in by staff from the ministry''s image tables.';

create function public.touch_supply_report()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  new.created_at := old.created_at;
  new.created_by := old.created_by;
  return new;
end;
$$;

create trigger china_supply_reports_touch
before update on public.china_supply_reports
for each row execute function public.touch_supply_report();

-- ───────────────────────── Collector bookkeeping ─────────────────────────

create table public.collect_jobs (
  job_key text primary key,
  source text not null,
  lane text not null,
  params jsonb not null default '{}'::jsonb,
  priority int not null default 100,
  sort_key text not null default '',
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed')),
  attempts int not null default 0,
  last_error text,
  run_after timestamptz not null default now(),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
comment on table public.collect_jobs is 'Work queue of the collector Edge Function: daily refreshes and the history backfill.';
create index collect_jobs_claim_idx on public.collect_jobs (lane, status, priority, sort_key desc, run_after);

create table public.api_usage (
  api text not null,
  day date not null,
  calls int not null default 0,
  primary key (api, day)
);
comment on table public.api_usage is 'Calls made per API and Korean calendar day, to stay under data.go.kr daily limits.';

create table public.collector_state (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Claim the next runnable job of a lane. Runs as the service role only.
create function public.claim_collect_job(p_lane text, p_exclude_sources text[] default '{}')
returns setof public.collect_jobs
language sql
set search_path = ''
as $$
  update public.collect_jobs j
     set status = 'running',
         attempts = j.attempts + 1,
         locked_until = now() + interval '5 minutes',
         updated_at = now()
   where j.job_key = (
     select c.job_key
       from public.collect_jobs c
      where c.lane = p_lane
        and c.run_after <= now()
        and not (c.source = any (p_exclude_sources))
        and (c.status = 'pending' or (c.status = 'running' and c.locked_until < now()))
      order by c.priority, c.sort_key desc, c.run_after
      limit 1
      for update skip locked
   )
  returning j.*;
$$;

-- Add n calls to today's counter and return the new total.
create function public.bump_api_usage(p_api text, p_day date, p_calls int default 1)
returns int
language sql
set search_path = ''
as $$
  insert into public.api_usage as u (api, day, calls)
  values (p_api, p_day, p_calls)
  on conflict (api, day) do update set calls = u.calls + excluded.calls
  returning u.calls;
$$;

-- Replace one market-day of aT rows atomically.
create function public.replace_at_market_day(p_date date, p_market text, p_rows jsonb)
returns int
language plpgsql
set search_path = ''
as $$
declare
  n int;
begin
  delete from public.at_trades where trade_date = p_date and market_code = p_market;
  insert into public.at_trades
  select * from jsonb_populate_recordset(null::public.at_trades, p_rows);
  get diagnostics n = row_count;
  insert into public.at_market_days (trade_date, market_code, row_count, fetched_at)
  values (p_date, p_market, n, now())
  on conflict (trade_date, market_code) do update set row_count = excluded.row_count, fetched_at = now();
  return n;
end;
$$;

-- Sum per-country rows against the totals for one month.
create function public.customs_month_check(p_ym text)
returns table (hs_code text, total_weight numeric, total_value numeric, country_weight numeric, country_value numeric, country_rows int)
language sql
stable
set search_path = ''
as $$
  select t.hs_code, t.weight_kg, t.value_usd,
         coalesce(sum(i.weight_kg), 0), coalesce(sum(i.value_usd), 0), count(i.country_code)::int
    from public.customs_totals t
    left join public.customs_imports i on i.ym = t.ym and i.hs_code = t.hs_code
   where t.ym = p_ym
   group by t.hs_code, t.weight_kg, t.value_usd;
$$;

-- Queue jobs. With p_refresh, an existing job that is not running is reset to
-- run now with the new params; without it, existing jobs are left alone.
create function public.enqueue_collect_jobs(p_jobs jsonb, p_refresh boolean default false)
returns int
language plpgsql
set search_path = ''
as $$
declare
  n int;
begin
  if p_refresh then
    insert into public.collect_jobs as c (job_key, source, lane, params, priority, sort_key)
    select j.job_key, j.source, j.lane, coalesce(j.params, '{}'::jsonb), j.priority, coalesce(j.sort_key, '')
      from jsonb_to_recordset(p_jobs) as j (job_key text, source text, lane text, params jsonb, priority int, sort_key text)
    on conflict (job_key) do update
      set params = excluded.params,
          priority = least(c.priority, excluded.priority),
          sort_key = excluded.sort_key,
          status = 'pending',
          attempts = 0,
          last_error = null,
          run_after = now(),
          locked_until = null,
          updated_at = now()
      where c.status <> 'running' or c.locked_until < now();
  else
    insert into public.collect_jobs (job_key, source, lane, params, priority, sort_key)
    select j.job_key, j.source, j.lane, coalesce(j.params, '{}'::jsonb), j.priority, coalesce(j.sort_key, '')
      from jsonb_to_recordset(p_jobs) as j (job_key text, source text, lane text, params jsonb, priority int, sort_key text)
    on conflict (job_key) do nothing;
  end if;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Store one 大蒜网 article: the region's own grades replace what is stored,
-- grades read from another region's article only fill days without their own.
create function public.save_china_article(p_article jsonb, p_own jsonb, p_derived jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.china_articles (article_id, region, title, price_date, published_at, url, body_text, fetched_at)
  select a.article_id, a.region, a.title, a.price_date, a.published_at, a.url, a.body_text, now()
    from jsonb_populate_record(null::public.china_articles, p_article) as a
  on conflict (article_id) do update
    set region = excluded.region, title = excluded.title, price_date = excluded.price_date,
        published_at = excluded.published_at, url = excluded.url, body_text = excluded.body_text,
        fetched_at = now();

  insert into public.china_grade_prices
  select * from jsonb_populate_recordset(null::public.china_grade_prices, p_own)
  on conflict (price_date, region, grade) do update
    set low = excluded.low, high = excluded.high, article_id = excluded.article_id,
        section = excluded.section, storage = excluded.storage,
        raw_name = excluded.raw_name, raw_line = excluded.raw_line;

  insert into public.china_grade_prices
  select * from jsonb_populate_recordset(null::public.china_grade_prices, p_derived)
  on conflict (price_date, region, grade) do nothing;
end;
$$;

-- Countries that sent Korea any garlic since a month, asked first each month.
create function public.customs_known_exporters(p_since text)
returns setof text
language sql
stable
set search_path = ''
as $$
  select distinct country_code from public.customs_imports where ym >= p_since order by 1;
$$;

-- ───────────────────────── Access ─────────────────────────

alter table public.china_articles enable row level security;
alter table public.china_grade_prices enable row level security;
alter table public.at_trades enable row level security;
alter table public.at_market_days enable row level security;
alter table public.kamis_prices enable row level security;
alter table public.customs_imports enable row level security;
alter table public.customs_totals enable row level security;
alter table public.customs_months enable row level security;
alter table public.fx_rates enable row level security;
alter table public.china_supply_reports enable row level security;
alter table public.collect_jobs enable row level security;
alter table public.api_usage enable row level security;
alter table public.collector_state enable row level security;

-- Nothing is reachable without signing in.
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon, authenticated, public;

-- Company members read every collected source.
grant select on
  public.china_articles, public.china_grade_prices,
  public.at_trades, public.at_market_days, public.at_days, public.at_daily,
  public.kamis_prices, public.kamis_daily,
  public.customs_imports, public.customs_totals, public.customs_months,
  public.fx_rates, public.fx_monthly,
  public.china_supply_reports
  to authenticated;

create policy "members read china articles" on public.china_articles for select to authenticated using (true);
create policy "members read china grade prices" on public.china_grade_prices for select to authenticated using (true);
create policy "members read at trades" on public.at_trades for select to authenticated using (true);
create policy "members read at market days" on public.at_market_days for select to authenticated using (true);
create policy "members read kamis prices" on public.kamis_prices for select to authenticated using (true);
create policy "members read customs imports" on public.customs_imports for select to authenticated using (true);
create policy "members read customs totals" on public.customs_totals for select to authenticated using (true);
create policy "members read customs months" on public.customs_months for select to authenticated using (true);
create policy "members read fx rates" on public.fx_rates for select to authenticated using (true);

-- Company members type in and correct supply reports; nobody deletes them from the app.
grant select, insert, update on public.china_supply_reports to authenticated;
create policy "members read supply reports" on public.china_supply_reports for select to authenticated using (true);
create policy "members add supply reports" on public.china_supply_reports for insert to authenticated with check (true);
create policy "members edit supply reports" on public.china_supply_reports for update to authenticated using (true) with check (true);

-- Collector bookkeeping is for the service role only.
revoke all on public.collect_jobs, public.api_usage, public.collector_state from authenticated;

-- The collector (service role) writes every source. Granted explicitly rather
-- than relying on the platform's default privileges.
grant select, insert, update, delete on all tables in schema public to service_role;
grant execute on function public.claim_collect_job(text, text[]) to service_role;
grant execute on function public.bump_api_usage(text, date, int) to service_role;
grant execute on function public.replace_at_market_day(date, text, jsonb) to service_role;
grant execute on function public.customs_month_check(text) to service_role;
grant execute on function public.enqueue_collect_jobs(jsonb, boolean) to service_role;
grant execute on function public.save_china_article(jsonb, jsonb, jsonb) to service_role;
grant execute on function public.customs_known_exporters(text) to service_role;
