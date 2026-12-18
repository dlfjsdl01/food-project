-- The morning insight written by AI, and China supply sheets read without
-- anyone typing them in (docs/specs/garlic-ai-insight/spec.md).

-- ───────────────────────── Supply sheets ─────────────────────────

alter table public.china_supply_reports
  add column source text not null default 'manual' check (source in ('manual', 'auto')),
  add column forecast_year int,
  add column wholesale_price_high numeric; -- 元/kg; wholesale_price is the low end when the sheet gives a range

comment on table public.china_supply_reports is 'China garlic supply-demand balance sheets: read from the ministry''s posts, or typed in by staff.';
comment on column public.china_supply_reports.source is 'manual once a signed-in person saved it; the collector never overwrites an existing row.';

-- Whatever a signed-in person saves is theirs, whatever the request says.
create function public.mark_supply_report_source()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.source := 'manual';
  end if;
  return new;
end;
$$;
revoke all on function public.mark_supply_report_source() from anon, authenticated, public;

create trigger china_supply_reports_source
before insert or update on public.china_supply_reports
for each row execute function public.mark_supply_report_source();

-- Sheets seen on the ministry's list. One without a report has not been read yet.
create table public.china_supply_notices (
  meeting text primary key check (meeting ~ '^\d{4}-\d{2}$'),
  published_on date not null,
  source_url text not null,
  found_at timestamptz not null default now()
);

-- The six sheets published before this reader existed, checked cell by cell
-- against the originals. A row someone already typed in stays as it is.
insert into public.china_supply_reports
  (meeting, published_on, source_url, forecast_year, planted_area, yield_per_mu, production, exports, opening_stock, closing_stock, processing, wholesale_price, wholesale_price_high, source)
values
  ('2025-06', '2025-06-10', 'https://scs.moa.gov.cn/jcyj/202506/t20250610_6474542.htm', 2025, 1188, 1.34, 1592, 310, 269, 315, 411, 9, 10, 'auto'),
  ('2025-09', '2025-09-11', 'https://scs.moa.gov.cn/jcyj/202509/t20250911_6477216.htm', 2025, 1188, 1.34, 1592, 319, 269, 315, 411, 9, 10, 'auto'),
  ('2025-12', '2025-12-17', 'https://scs.moa.gov.cn/jcyj/202512/t20251217_6479840.htm', 2026, 1200, 1.33, 1595, 340, 315, 325, 429, 9, 10, 'auto'),
  ('2026-03', '2026-03-30', 'https://scs.moa.gov.cn/jcyj/202603/t20260330_6482827.htm', 2026, 1283, 1.25, 1599, 327, 297, 324, 434, 9, 10, 'auto'),
  ('2026-06', '2026-06-22', 'https://scs.moa.gov.cn/jcyj/202606/t20260623_6485239.htm', 2026, 1283, 1.28, 1645, 353, 297, 331, 440, 9, 10, 'auto'),
  ('2026-09', '2026-09-22', 'https://scs.moa.gov.cn/jcyj/202610/t20261009_6488437.htm', 2026, 1283, 1.28, 1645, 338, 297, 337, 449, 9, 10, 'auto')
on conflict (meeting) do nothing;

-- ───────────────────────── Insight ─────────────────────────

create table public.insights (
  -- the latest day the facts are from, which is the 기준일 shown with the text
  data_date date primary key,
  kind text not null check (kind in ('ai', 'fallback')),
  headline text not null,
  points jsonb not null default '[]'::jsonb, -- [{change, meaning}]
  used jsonb not null default '{}'::jsonb,   -- fact key → the line given, for facts the text quotes
  model text,
  made_at timestamptz not null default now()
);
comment on table public.insights is 'The text at the top of the morning screen, one per reference day, written once a day after collection.';

-- ───────────────────────── Access ─────────────────────────

alter table public.china_supply_notices enable row level security;
alter table public.insights enable row level security;
revoke all on public.china_supply_notices, public.insights from anon, authenticated;
grant select on public.china_supply_notices, public.insights to authenticated;
create policy "members read supply notices" on public.china_supply_notices for select to authenticated using (true);
create policy "members read insights" on public.insights for select to authenticated using (true);
grant select, insert, update, delete on public.china_supply_notices, public.insights to service_role;
