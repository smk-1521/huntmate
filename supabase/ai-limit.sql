-- Daily AI limit for each person. Paste this whole file into Supabase > SQL Editor and press Run.
-- It is safe to run more than once.

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  questions int not null default 0,
  requests int not null default 0,
  primary key (user_id, day)
);

-- Nobody can read or change this table directly. Only the function below can.
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- Called by the HuntMate server with the person's own login, so the database checks who they are.
--   'peek'     how many questions are left
--   'request'  one call to the AI is about to start. A question can need several calls
--   'question' a question was answered, so count it. Failed questions are never counted
create or replace function public.use_ai(step text) returns json
  language plpgsql security definer set search_path = ''
as $$
declare
  max_questions constant int := 10;
  max_requests constant int := 40;
  me uuid := auth.uid();
  today date := (now() at time zone 'Asia/Kolkata')::date;
  used public.ai_usage;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into public.ai_usage (user_id, day) values (me, today) on conflict do nothing;
  if step = 'request' then
    update public.ai_usage set requests = requests + 1 where user_id = me and day = today and requests < max_requests;
    if not found then return json_build_object('blocked', true, 'left', 0, 'limit', max_questions); end if;
  elsif step = 'question' then
    update public.ai_usage set questions = questions + 1 where user_id = me and day = today;
  end if;
  select * into used from public.ai_usage where user_id = me and day = today;
  delete from public.ai_usage where user_id = me and day < today;
  return json_build_object('blocked', false, 'left', greatest(0, max_questions - used.questions), 'limit', max_questions);
end $$;

revoke all on function public.use_ai(text) from public, anon;
grant execute on function public.use_ai(text) to authenticated;
