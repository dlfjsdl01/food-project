-- Local development only: `supabase db reset` loads this file; it is never pushed to the hosted project.
-- A staff account for signing in to the local app (sign-up is off, so accounts are made here or by the owner).
-- email: staff@garlic.test
with u as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', '8cfc6f41-ad17-4349-8ca6-500c65e456e0', 'authenticated', 'authenticated', 'staff@garlic.test',
    extensions.crypt('zYa8e0obLBP-i2ALHzduEM84', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
  )
  on conflict (id) do nothing
  returning id, email
)
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from u;
