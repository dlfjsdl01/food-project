-- Run the collector Edge Function every two minutes.
--
-- Each run plans the day's refresh jobs and the history backfill, then works
-- through the queue for about 100 seconds while keeping each source's request
-- spacing and daily call limit (see supabase/functions/_shared/collector).
--
-- The function URL and the secret key are read from Supabase Vault at run
-- time. They are created outside migrations because they hold a secret:
--   select vault.create_secret('<project url>', 'project_url');
--   select vault.create_secret('<secret key>', 'secret_key');
-- Until both exist the job posts nowhere and nothing is collected.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule(
  'collect-tick',
  '*/2 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/collect',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')
    ),
    body := jsonb_build_object('trigger', 'cron'),
    timeout_milliseconds := 150000
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'project_url')
    and exists (select 1 from vault.decrypted_secrets where name = 'secret_key');
  $$
);
