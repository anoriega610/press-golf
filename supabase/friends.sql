-- Strokes: friends. Run this once in Supabase (SQL Editor → New query → paste → Run).
-- Safe to run again.

-- 1) A public-ish profile for each person: what friends can see
create table if not exists public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  display_name   text not null default '',
  username       text unique check (username is null or username ~ '^[a-z0-9_]{3,20}$'),
  venmo          text not null default '',
  ghin           text not null default '',
  handicap_index numeric(4,1),
  updated_at     timestamptz not null default now()
);

-- 2) Friend requests and friendships (one row per pair of people)
create table if not exists public.friendships (
  id         uuid primary key default gen_random_uuid(),
  requester  uuid not null references auth.users (id) on delete cascade,
  addressee  uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index if not exists friendships_one_per_pair
  on public.friendships (least(requester, addressee), greatest(requester, addressee));

-- 3) Everyone who signs up gets a profile automatically (named after their email)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name) values (new.id, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
-- ...and people who already signed up get one now
insert into public.profiles (id, display_name)
  select id, split_part(email, '@', 1) from auth.users on conflict (id) do nothing;

-- 4) Privacy rules
alter table public.profiles    enable row level security;
alter table public.friendships enable row level security;

drop policy if exists "See own and friends' profiles" on public.profiles;
drop policy if exists "Create own profile"            on public.profiles;
drop policy if exists "Edit own profile"              on public.profiles;
create policy "See own and friends' profiles" on public.profiles for select to authenticated using (
  id = (select auth.uid()) or exists (
    select 1 from public.friendships f where f.status = 'accepted' and (
      (f.requester = (select auth.uid()) and f.addressee = profiles.id) or
      (f.addressee = (select auth.uid()) and f.requester = profiles.id))));
create policy "Create own profile" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "Edit own profile"   on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "See own friendships"    on public.friendships;
drop policy if exists "Send friend requests"   on public.friendships;
drop policy if exists "Accept requests to me"  on public.friendships;
drop policy if exists "Remove own friendships" on public.friendships;
create policy "See own friendships"    on public.friendships for select to authenticated using ((select auth.uid()) in (requester, addressee));
create policy "Send friend requests"   on public.friendships for insert to authenticated with check (requester = (select auth.uid()) and status = 'pending');
create policy "Accept requests to me"  on public.friendships for update to authenticated using (addressee = (select auth.uid())) with check (addressee = (select auth.uid()) and status = 'accepted');
create policy "Remove own friendships" on public.friendships for delete to authenticated using ((select auth.uid()) in (requester, addressee));

-- 5) Find a player by exact username or email (exact match only, so nobody can browse the member list)
create or replace function public.find_player(q text)
returns table (id uuid, display_name text, username text)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.username
  from public.profiles p join auth.users u on u.id = p.id
  where p.id <> auth.uid()
    and length(trim(q)) >= 3
    and (p.username = lower(trim(leading '@' from trim(q))) or lower(u.email) = lower(trim(q)))
  limit 5
$$;

-- 6) Pending requests with the other person's name (before you're friends you only see name and username)
create or replace function public.my_requests()
returns table (id uuid, direction text, other_id uuid, display_name text, username text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select f.id,
         case when f.requester = auth.uid() then 'outgoing' else 'incoming' end,
         p.id, p.display_name, p.username, f.created_at
  from public.friendships f
  join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where f.status = 'pending' and auth.uid() in (f.requester, f.addressee)
  order by f.created_at desc
$$;

revoke execute on function public.find_player(text) from public, anon;
revoke execute on function public.my_requests()     from public, anon;
grant  execute on function public.find_player(text) to authenticated;
grant  execute on function public.my_requests()     to authenticated;
