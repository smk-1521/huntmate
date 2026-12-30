-- HuntMate accounts. Paste this whole file into Supabase > SQL Editor and press Run.
-- It is safe to run more than once. It never deletes saved jobs.

create table if not exists public.jobs (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 100),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 40000),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 40000),
  updated_at timestamptz not null default now()
);

-- Row level security: the database itself refuses any row that is not yours.
alter table public.jobs enable row level security;
alter table public.profiles enable row level security;

drop policy if exists "own jobs only" on public.jobs;
create policy "own jobs only" on public.jobs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own profile only" on public.profiles;
create policy "own profile only" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Only people who have signed in can reach these tables at all.
revoke all on public.jobs, public.profiles from anon, authenticated;
grant select, insert, update, delete on public.jobs, public.profiles to authenticated;

-- Lets a signed-in person delete their own account. Their rows go with it.
create or replace function public.delete_my_account() returns void
  language sql security definer set search_path = ''
  as $$ delete from auth.users where id = (select auth.uid()) $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
