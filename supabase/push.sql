-- Strokes: phone notifications (web push)
-- Run after setup.sql and social.sql. Safe to run again.
--
-- How it works:
--   1. Each phone or browser that turns on alerts saves a "push subscription" in push_subs.
--   2. Every minute, a scheduled job in the database checks whether anything is due
--      (a new notification, or a tee time 24 or 12 hours away).
--   3. If something is due it calls Strokes' /api/push, which signs the messages with the
--      VAPID private key (kept in Vercel, never in the code) and sends them.

-- 1) Push subscriptions, one row per phone/browser
create table if not exists public.push_subs (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;
drop policy if exists "Read own push subs"   on public.push_subs;
drop policy if exists "Add own push subs"    on public.push_subs;
drop policy if exists "Update own push subs" on public.push_subs;
drop policy if exists "Delete own push subs" on public.push_subs;
create policy "Read own push subs"   on public.push_subs for select to authenticated using (user_id = (select auth.uid()));
create policy "Add own push subs"    on public.push_subs for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Update own push subs" on public.push_subs for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Delete own push subs" on public.push_subs for delete to authenticated using (user_id = (select auth.uid()));

-- A phone that signs into a different account takes its subscription with it
create or replace function public.push_save(ep text, key text, secret text) returns void
language sql security definer set search_path = public as $$
  insert into public.push_subs (endpoint, user_id, p256dh, auth) values (ep, auth.uid(), key, secret)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now()
$$;
revoke execute on function public.push_save(text, text, text) from public, anon;
grant execute on function public.push_save(text, text, text) to authenticated;

-- 2) What has already been sent
alter table public.notifications add column if not exists pushed_at timestamptz;
alter table public.live_rounds  add column if not exists reminded_at timestamptz;   -- 12-hour reminder sent
alter table public.live_rounds  add column if not exists reminded_24 timestamptz;   -- 24-hour reminder sent
-- Don't send alerts for anything that happened before this feature existed
update public.notifications set pushed_at = created_at where pushed_at is null and created_at < now() - interval '10 minutes';

-- Tee time as a timestamp (null if the round isn't scheduled)
create or replace function public.push_tee(s jsonb) returns timestamptz
language sql immutable set search_path = public as $$
  select case when coalesce(s -> 'round' -> 'sched' ->> 'at', '') ~ '^\d{4}-\d\d-\d\dT' then (s -> 'round' -> 'sched' ->> 'at')::timestamptz end
$$;

-- 6) Payment reminders: 4, 12 and 24 hours after a round, to whoever still owes (or is owed) money.
--    The phone that finishes the round schedules them for itself and friends who played; "Mark as
--    Paid" by anyone in that payment clears the rest and records it for both people.
create table if not exists public.pay_reminders (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  round_ref  text not null check (length(round_ref) between 1 and 80),
  tx_key     text not null check (length(tx_key) between 1 and 120),
  body       text not null check (length(body) <= 200),
  due_at     timestamptz not null,
  sent_at    timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, round_ref, tx_key, due_at)
);
create index if not exists pay_reminders_due on public.pay_reminders (due_at) where sent_at is null;
create table if not exists public.pay_marks (
  round_ref text not null,
  tx_key    text not null,
  marked_by uuid default auth.uid() references auth.users (id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (round_ref, tx_key)
);
grant select, insert, delete on public.pay_reminders to authenticated;
grant select on public.pay_marks to authenticated;
alter table public.pay_reminders enable row level security;
alter table public.pay_marks enable row level security;
drop policy if exists "My payment reminders" on public.pay_reminders;
drop policy if exists "Schedule payment reminders" on public.pay_reminders;
create policy "My payment reminders" on public.pay_reminders for select to authenticated using (user_id = (select auth.uid()) or created_by = (select auth.uid()));
create policy "Schedule payment reminders" on public.pay_reminders for insert to authenticated with check (
  created_by = (select auth.uid()) and (user_id = (select auth.uid()) or public.is_friend(user_id))
  and due_at between now() and now() + interval '2 days');
-- pay_marks are read and written only through the functions below

-- Is the caller part of this round's payments? (scheduled them, was reminded, hosted or joined the live round)
create or replace function public.pay_involved(ref text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pay_reminders where round_ref = ref and (user_id = auth.uid() or created_by = auth.uid()))
      or exists (select 1 from public.live_rounds r where r.id::text = ref and (r.host = auth.uid()
           or exists (select 1 from public.round_members m where m.round_id = r.id and m.user_id = auth.uid() and m.status = 'joined')))
$$;
create or replace function public.pay_mark(ref text, k text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.pay_involved(ref) then raise exception 'Not part of this round'; end if;
  insert into public.pay_marks (round_ref, tx_key, marked_by) values (ref, k, auth.uid()) on conflict (round_ref, tx_key) do nothing;
  delete from public.pay_reminders where round_ref = ref and tx_key = k and sent_at is null;
end $$;
create or replace function public.pay_unmark(ref text, k text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.pay_involved(ref) then raise exception 'Not part of this round'; end if;
  delete from public.pay_marks where round_ref = ref and tx_key = k;
end $$;
create or replace function public.pay_marks_for(refs text[]) returns table (round_ref text, tx_key text, marked_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.round_ref, m.tx_key, m.marked_at from public.pay_marks m where m.round_ref = any(refs) and public.pay_involved(m.round_ref)
$$;
revoke execute on function public.pay_involved(text), public.pay_mark(text, text), public.pay_unmark(text, text), public.pay_marks_for(text[]) from public, anon;
grant execute on function public.pay_involved(text), public.pay_mark(text, text), public.pay_unmark(text, text), public.pay_marks_for(text[]) to authenticated;

-- 3) Is anything due? (cheap check the job runs every minute)
create or replace function public.push_pending() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
      select 1 from public.notifications n join public.push_subs s on s.user_id = n.user_id
      where n.pushed_at is null and n.created_at > now() - interval '30 minutes' and n.kind <> 'reaction')
    or exists (select 1 from public.pay_reminders p join public.push_subs s on s.user_id = p.user_id where p.sent_at is null and p.due_at <= now())
    or exists (
      select 1 from public.live_rounds r
      where r.status = 'live' and r.reminded_at is null
        and coalesce((r.state -> 'round' ->> 'started')::boolean, false) = false
        and (public.push_tee(r.state) between now() - interval '15 minutes' and now() + interval '12 hours'
          or (r.reminded_24 is null and public.push_tee(r.state) > now() + interval '12 hours' and public.push_tee(r.state) <= now() + interval '24 hours')))
$$;
revoke execute on function public.push_pending() from public, anon, authenticated;

-- 4) Hand out what's due and mark it sent (only the server can call this)
create or replace function public.push_claim()
returns table (endpoint text, p256dh text, auth text, title text, body text, url text)
language plpgsql security definer set search_path = public as $$
declare n record; r record;
begin
  -- New notifications
  for n in
    update public.notifications x set pushed_at = now()
    where x.pushed_at is null and x.created_at > now() - interval '30 minutes'
    returning x.*
  loop
    continue when n.kind = 'reaction';   -- reactions stay in the app only
    return query
      select s.endpoint, s.p256dh, s.auth,
        case n.kind
          when 'friend_request' then 'Friend request'
          when 'friend_accept'  then 'New friend'
          when 'referral'       then 'New friend'
          when 'invite'         then 'Round invite'
          when 'joined'         then 'Someone joined your round'
          when 'declined'       then 'Can''t make it'
          when 'round_final'    then 'Round results'
          when 'comment'        then 'New comment'
          when 'group_invite'   then 'Group invite'
          when 'league_invite'  then 'League invite'
          when 'league_join'    then 'New league member'
          when 'group_join'     then 'New group member'
          else 'Strokes' end,
        case n.kind
          when 'friend_request' then coalesce(nullif(n.actor_name, ''), 'Someone') || ' sent you a friend request.'
          when 'friend_accept'  then coalesce(nullif(n.actor_name, ''), 'Someone') || ' accepted your friend request.'
          when 'referral'       then coalesce(nullif(n.actor_name, ''), 'Someone') || ' joined Strokes from your invite.'
          when 'invite'         then coalesce(nullif(n.actor_name, ''), 'A friend') || ' added you to a round' || coalesce(' at ' || nullif(n.body, ''), '') || '.'
          when 'joined'         then coalesce(nullif(n.actor_name, ''), 'Someone') || ' is in' || coalesce(' for ' || nullif(n.body, ''), '') || '.'
          when 'declined'       then coalesce(nullif(n.actor_name, ''), 'Someone') || ' can''t make it' || coalesce(' to ' || nullif(n.body, ''), '') || '.'
          when 'round_final'    then 'Final results' || coalesce(' from ' || nullif(n.body, ''), '') || ' are in. See who owes who.'
          when 'comment'        then coalesce(nullif(n.actor_name, ''), 'Someone') || ': ' || left(n.body, 100)
          when 'group_invite'   then coalesce(nullif(n.actor_name, ''), 'A friend') || ' invited you to the group ' || n.body || '.'
          when 'league_invite'  then coalesce(nullif(n.actor_name, ''), 'A friend') || ' invited you to the league ' || n.body || '.'
          when 'league_join'    then coalesce(nullif(n.actor_name, ''), 'Someone') || ' joined your league ' || n.body || '.'
          when 'group_join'     then coalesce(nullif(n.actor_name, ''), 'Someone') || ' joined ' || n.body || '.'
          else 'You have a new notification.' end,
        case when n.kind in ('friend_request', 'friend_accept', 'referral', 'group_invite', 'group_join') then '/#social' when n.kind in ('league_invite', 'league_join') then '/#leagues' else '/#home' end
      from public.push_subs s where s.user_id = n.user_id;
  end loop;

  -- Payment reminders that are due (anything over a day late is dropped rather than sent)
  for n in
    update public.pay_reminders x set sent_at = now()
    where x.sent_at is null and x.due_at <= now()
    returning x.*
  loop
    continue when n.due_at < now() - interval '1 day';
    return query select s.endpoint, s.p256dh, s.auth, 'Payment reminder'::text, n.body, '/#home'::text from public.push_subs s where s.user_id = n.user_id;
  end loop;

  -- Tee time reminders: 24 hours before, then 12 hours before
  -- (a round scheduled less than 12 hours out gets just the second one)
  for r in
    with day as (
      update public.live_rounds x set reminded_24 = now()
      where x.status = 'live' and x.reminded_24 is null and x.reminded_at is null
        and coalesce((x.state -> 'round' ->> 'started')::boolean, false) = false
        and public.push_tee(x.state) > now() + interval '12 hours' and public.push_tee(x.state) <= now() + interval '24 hours'
      returning x.id, x.host, x.course, x.state, 24 as hrs),
    half as (
      update public.live_rounds x set reminded_at = now(), reminded_24 = coalesce(x.reminded_24, now())
      where x.status = 'live' and x.reminded_at is null
        and coalesce((x.state -> 'round' ->> 'started')::boolean, false) = false
        and public.push_tee(x.state) between now() - interval '15 minutes' and now() + interval '12 hours'
      returning x.id, x.host, x.course, x.state, 12 as hrs)
    select * from day union all select * from half
  loop
    return query
      select s.endpoint, s.p256dh, s.auth,
        case when r.hrs = 24 then 'Golf tomorrow' else 'Tee time coming up' end,
        'Your round' || coalesce(' at ' || nullif(r.course, ''), '') || ' tees off '
          || trim(to_char(public.push_tee(r.state) at time zone coalesce(nullif(r.state -> 'round' -> 'sched' ->> 'tz', ''), 'America/Los_Angeles'), 'FMDy "at" FMHH12:MI AM')) || '.'
          || case when u.uid <> r.host then ' See who''s in.'
                  when coalesce((r.state -> 'round' -> 'sched' ->> 'ready')::boolean, false) then ' Tap Start round when you get there.'
                  else ' Set up tees and games before you go.' end,
        case when u.uid = r.host then '/#home' else '/#social' end
      from (select r.host as uid
            union select m.user_id from public.round_members m where m.round_id = r.id and m.status = 'joined') u
      join public.push_subs s on s.user_id = u.uid;
  end loop;
end $$;
revoke execute on function public.push_claim() from public, anon, authenticated;
grant execute on function public.push_claim() to service_role;

-- Phones that have turned alerts off or uninstalled the app
create or replace function public.push_drop(ep text) returns void
language sql security definer set search_path = public as $$ delete from public.push_subs where endpoint = ep $$;
revoke execute on function public.push_drop(text) from public, anon, authenticated;
grant execute on function public.push_drop(text) to service_role;

-- 5) The every-minute job (pg_cron + pg_net, both built into Supabase)
create table if not exists public.push_settings (id int primary key default 1 check (id = 1), site text not null);
alter table public.push_settings enable row level security;   -- no policies: only the database itself reads it
insert into public.push_settings (site) values ('https://strokes-golf-games.vercel.app') on conflict (id) do nothing;
-- moved from the app's first address
update public.push_settings set site = 'https://strokes-golf-games.vercel.app' where site = 'https://press-golf-kappa.vercel.app';

create or replace function public.push_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.push_pending() then
    perform net.http_post(url := (select site from public.push_settings) || '/api/push',
                          body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb);
  end if;
end $$;
revoke execute on function public.push_tick() from public, anon, authenticated;

create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.schedule('strokes-push', '* * * * *', 'select public.push_tick()');

