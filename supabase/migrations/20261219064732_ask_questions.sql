-- Questions people write on the question screen, with the answer they were shown.
-- Each person reads only their own; rows are deleted after 90 days.

create table public.ask_questions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  asked_at timestamptz not null default now(),
  question text not null check (char_length(question) between 1 and 200),
  -- answered: a full answer. refused: something this service does not answer.
  -- plain: the rows without sentences. unclear: not understood.
  -- failed: the AI did not answer. exhausted: the AI's free daily use ran out.
  status text not null default 'pending' check (status in ('pending', 'answered', 'refused', 'plain', 'unclear', 'failed', 'exhausted')),
  answer jsonb check (pg_column_size(answer) < 65536),
  model text check (char_length(model) < 100),
  feedback text check (feedback in ('good', 'bad'))
);
create index ask_questions_user_idx on public.ask_questions (user_id, asked_at desc);
create index ask_questions_asked_at_idx on public.ask_questions (asked_at);

alter table public.ask_questions enable row level security;
revoke all on public.ask_questions from anon, authenticated;
-- Rows are written only by the functions below, which count the day's questions.
grant select on public.ask_questions to authenticated;
grant update (feedback) on public.ask_questions to authenticated;
create policy "own questions are readable" on public.ask_questions for select to authenticated using ((select auth.uid()) = user_id);
create policy "own questions take feedback" on public.ask_questions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Which button was pressed on a fixed question's answer, and nothing about who.
create table public.ask_fixed_feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  question_key text not null check (question_key ~ '^[a-z:]{1,20}$'),
  feedback text not null check (feedback in ('good', 'bad'))
);
alter table public.ask_fixed_feedback enable row level security;
revoke all on public.ask_fixed_feedback from anon, authenticated;
grant insert (question_key, feedback) on public.ask_fixed_feedback to authenticated;
create policy "signed-in people leave feedback" on public.ask_fixed_feedback for insert to authenticated with check (true);

-- Why no more questions can be asked today, or null. Days are Korean days.
-- A question that got no answer does not count against the person, but does
-- against the company, because it may have used the AI. One left unfinished for
-- two minutes got no answer.
create function public.ask_limit() returns text
language sql stable security definer set search_path = ''
as $$
  with today as (
    select q.user_id, q.status, q.asked_at
      from public.ask_questions q
     where q.asked_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
  )
  select case
    when (select auth.uid()) is null then 'signed_out'
    when (select count(*) from today
           where user_id = (select auth.uid())
             and status not in ('failed', 'exhausted')
             and (status <> 'pending' or asked_at > now() - interval '2 minutes')) >= 30 then 'person'
    when (select count(*) from today) >= 100 then 'company'
    -- the AI's free daily use starts again at 00:00 UTC, 9 in the morning in Korea
    when exists (select 1 from public.ask_questions q
                  where q.status = 'exhausted'
                    and q.asked_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC') then 'ai'
  end
$$;

-- Records a question before the AI is asked: {"id": 1} or {"limit": "person"}.
create function public.ask_begin(p_question text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_limit text;
  v_id bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- one at a time, so that two questions at once cannot both take the last place
  perform pg_advisory_xact_lock(hashtext('public.ask_begin'));
  v_limit := public.ask_limit();
  if v_limit is not null then
    return jsonb_build_object('limit', v_limit);
  end if;
  insert into public.ask_questions (user_id, question) values ((select auth.uid()), p_question) returning id into v_id;
  return jsonb_build_object('id', v_id);
end
$$;

-- Stores how one's own question ended, once.
create function public.ask_finish(p_id bigint, p_status text, p_answer jsonb, p_model text) returns void
language sql security definer set search_path = ''
as $$
  update public.ask_questions
     set status = p_status, answer = p_answer, model = p_model
   where id = p_id and user_id = (select auth.uid()) and status = 'pending' and p_status <> 'pending'
$$;

revoke all on function public.ask_limit(), public.ask_begin(text), public.ask_finish(bigint, text, jsonb, text) from anon, authenticated, public;
grant execute on function public.ask_limit(), public.ask_begin(text), public.ask_finish(bigint, text, jsonb, text) to authenticated;

select cron.schedule('ask-retention', '17 * * * *', $$delete from public.ask_questions where asked_at < now() - interval '90 days'$$);
