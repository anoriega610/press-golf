-- Strokes: run this once in Supabase (SQL Editor → New query → paste → Run).
-- One row per person holds all their Strokes data as JSON.
create table if not exists public.user_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- Row-level security: each signed-in person can only see and change their own row.
alter table public.user_state enable row level security;

drop policy if exists "Read own data"   on public.user_state;
drop policy if exists "Insert own data" on public.user_state;
drop policy if exists "Update own data" on public.user_state;
drop policy if exists "Delete own data" on public.user_state;

create policy "Read own data"   on public.user_state for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own data" on public.user_state for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own data" on public.user_state for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Delete own data" on public.user_state for delete to authenticated using ((select auth.uid()) = user_id);
