-- The free-question pilot is intentionally limited to admins. Fixed questions
-- remain available to every signed-in user; this function protects the route
-- even when someone calls the RPC directly.
alter table public.ask_questions drop constraint if exists ask_questions_model_check;
alter table public.ask_questions add constraint ask_questions_model_check
  check (model is null or model in ('@cf/google/gemma-4-26b-a4b-it', '@cf/openai/gpt-oss-120b'));

create or replace function public.ask_begin(p_question text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_limit text;
  v_id bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'admin free-question pilot required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.ask_begin'));
  v_limit := public.ask_limit();
  if v_limit is not null then
    return jsonb_build_object('limit', v_limit);
  end if;
  insert into public.ask_questions (user_id, question) values ((select auth.uid()), p_question) returning id into v_id;
  return jsonb_build_object('id', v_id);
end
$$;

revoke all on function public.ask_begin(text) from anon, authenticated, public;
grant execute on function public.ask_begin(text) to authenticated;
