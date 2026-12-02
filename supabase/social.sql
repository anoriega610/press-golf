-- Strokes: friends, feed, live rounds and notifications.
-- Run this once in Supabase (SQL Editor → New query → paste → Run). Safe to run again.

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

-- First and last name (required at sign-up; older accounts are asked to add theirs). display_name = "First Last".
alter table public.profiles add column if not exists first_name text not null default '';
alter table public.profiles add column if not exists last_name  text not null default '';

-- Can people find you by searching your name? (exact username/email search always works)
alter table public.profiles add column if not exists findable boolean not null default true;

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
declare
  fname text := left(trim(coalesce(new.raw_user_meta_data ->> 'first_name', '')), 30);
  lname text := left(trim(coalesce(new.raw_user_meta_data ->> 'last_name', '')), 30);
begin
  insert into public.profiles (id, display_name, first_name, last_name)
  values (new.id, coalesce(nullif(trim(fname || ' ' || lname), ''), nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Golfer'), fname, lname)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
-- ...and people who already signed up get one now
insert into public.profiles (id, display_name)
  select id, coalesce(nullif(split_part(coalesce(email, ''), '@', 1), ''), 'Golfer') from auth.users on conflict (id) do nothing;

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

-- 5) Find a player by exact username, email or phone number (exact match only, so nobody can browse the member list)
create or replace function public.find_player(q text)
returns table (id uuid, display_name text, username text)
language sql stable security definer set search_path = public as $$
  -- Exact username, email or phone always works. Names match the start of each word ("nick nor" finds
  -- Nick Noriega), only for people who allow it, and only show name and username.
  select x.id, x.display_name, x.username from (
    select p.id, p.display_name, p.username,
           (p.username = lower(trim(leading '@' from trim(q))) or lower(u.email) = lower(trim(q))
            or (length(regexp_replace(q, '\D', '', 'g')) >= 10
                and u.phone in (regexp_replace(q, '\D', '', 'g'), '1' || regexp_replace(q, '\D', '', 'g')))) as exact,
           p.findable and not exists (
             select 1 from unnest(regexp_split_to_array(lower(trim(q)), '\s+')) w
             where position(' ' || w in ' ' || lower(p.first_name || ' ' || p.last_name || ' ' || p.display_name)) = 0) as by_name
    from public.profiles p join auth.users u on u.id = p.id
    where p.id <> auth.uid() and length(trim(q)) >= 3
  ) x
  where x.exact or x.by_name
  order by x.exact desc, x.display_name
  limit 10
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

-- =====================================================================
-- 7) Helpers used by the privacy rules below
-- =====================================================================
create or replace function public.is_friend(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from public.friendships f where f.status = 'accepted' and (
      (f.requester = auth.uid() and f.addressee = other) or (f.addressee = auth.uid() and f.requester = other)))
$$;

-- =====================================================================
-- 8) Feed: posted rounds, comments, reactions
-- =====================================================================
create table if not exists public.posts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  played_on  date not null default current_date,
  course     text not null default '',
  score      int,
  summary    jsonb not null default '{}'::jsonb,
  caption    text not null default '' check (char_length(caption) <= 280),
  created_at timestamptz not null default now()
);
create index if not exists posts_by_user on public.posts (user_id, created_at desc);

create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
alter table public.comments add column if not exists author_name text not null default '';
create index if not exists comments_by_post on public.comments (post_id, created_at);
-- stamp the commenter's name so friends-of-friends still see who wrote it
create or replace function public.comment_author() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.author_name := coalesce((select display_name from public.profiles where id = new.user_id), '');
  return new;
end $$;
drop trigger if exists comment_author_name on public.comments;
create trigger comment_author_name before insert on public.comments for each row execute function public.comment_author();

create table if not exists public.reactions (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('fire', 'clap', 'laugh', 'flag', 'money')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, kind)
);

alter table public.posts     enable row level security;
alter table public.comments  enable row level security;
alter table public.reactions enable row level security;

drop policy if exists "Friends see posts"   on public.posts;
drop policy if exists "Post own rounds"     on public.posts;
drop policy if exists "Edit own posts"      on public.posts;
drop policy if exists "Delete own posts"    on public.posts;
create policy "Friends see posts" on public.posts for select to authenticated using (public.is_friend(user_id));
create policy "Post own rounds"   on public.posts for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Edit own posts"    on public.posts for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Delete own posts"  on public.posts for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "See comments on visible posts" on public.comments;
drop policy if exists "Comment on visible posts"      on public.comments;
drop policy if exists "Delete own comments"           on public.comments;
create policy "See comments on visible posts" on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy "Comment on visible posts" on public.comments for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy "Delete own comments" on public.comments for delete to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.posts p where p.id = post_id and p.user_id = (select auth.uid())));

drop policy if exists "See reactions on visible posts" on public.reactions;
drop policy if exists "React to visible posts"         on public.reactions;
drop policy if exists "Remove own reactions"           on public.reactions;
create policy "See reactions on visible posts" on public.reactions for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy "React to visible posts" on public.reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy "Remove own reactions" on public.reactions for delete to authenticated using (user_id = (select auth.uid()));

-- =====================================================================
-- 9) Live rounds: the host's round, and the friends invited to it
-- =====================================================================
create table if not exists public.live_rounds (
  id         uuid primary key default gen_random_uuid(),
  host       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course     text not null default '',
  state      jsonb not null default '{}'::jsonb,
  status     text not null default 'live' check (status in ('live', 'finished', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.round_members (
  round_id   uuid not null references public.live_rounds (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'invited' check (status in ('invited', 'joined', 'declined')),
  created_at timestamptz not null default now(),
  primary key (round_id, user_id)
);

create or replace function public.is_round_host(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.live_rounds r where r.id = rid and r.host = auth.uid())
$$;
create or replace function public.is_round_member(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.round_members m where m.round_id = rid and m.user_id = auth.uid() and m.status <> 'declined')
$$;

alter table public.live_rounds   enable row level security;
alter table public.round_members enable row level security;

drop policy if exists "Host and players see round" on public.live_rounds;
drop policy if exists "Host creates round"         on public.live_rounds;
drop policy if exists "Host updates round"         on public.live_rounds;
drop policy if exists "Host deletes round"         on public.live_rounds;
create policy "Host and players see round" on public.live_rounds for select to authenticated using (host = (select auth.uid()) or public.is_round_member(id));
create policy "Host creates round" on public.live_rounds for insert to authenticated with check (host = (select auth.uid()));
create policy "Host updates round" on public.live_rounds for update to authenticated using (host = (select auth.uid())) with check (host = (select auth.uid()));
create policy "Host deletes round" on public.live_rounds for delete to authenticated using (host = (select auth.uid()));

drop policy if exists "See own invites and host sees all" on public.round_members;
drop policy if exists "Host invites friends"              on public.round_members;
drop policy if exists "Answer own invite"                 on public.round_members;
drop policy if exists "Leave or remove"                   on public.round_members;
create policy "See own invites and host sees all" on public.round_members for select to authenticated using (user_id = (select auth.uid()) or public.is_round_host(round_id));
create policy "Host invites friends" on public.round_members for insert to authenticated with check (public.is_round_host(round_id) and public.is_friend(user_id) and status = 'invited');
create policy "Answer own invite" on public.round_members for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Leave or remove" on public.round_members for delete to authenticated using (user_id = (select auth.uid()) or public.is_round_host(round_id));

-- =====================================================================
-- 10) Notifications, created automatically by the database
-- =====================================================================
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  actor      uuid references auth.users (id) on delete cascade,
  actor_name text not null default '',
  kind       text not null,
  post_id    uuid references public.posts (id) on delete cascade,
  round_id   uuid references public.live_rounds (id) on delete cascade,
  body       text not null default '',
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_inbox on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "Read own notifications"   on public.notifications;
drop policy if exists "Update own notifications" on public.notifications;
drop policy if exists "Delete own notifications" on public.notifications;
create policy "Read own notifications"   on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "Update own notifications" on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Delete own notifications" on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.notify(recipient uuid, who uuid, what text, post uuid, rnd uuid, txt text) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, actor, actor_name, kind, post_id, round_id, body)
  select recipient, who, coalesce((select display_name from public.profiles where id = who), ''), what, post, rnd, left(coalesce(txt, ''), 140)
  where recipient is not null and recipient <> who
$$;
revoke execute on function public.notify(uuid, uuid, text, uuid, uuid, text) from public, anon, authenticated;

create or replace function public.on_friendship() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'accepted' then perform public.notify(new.requester, new.addressee, 'referral', null, null, '');   -- signed up from an invite link
  elsif tg_op = 'INSERT' then perform public.notify(new.addressee, new.requester, 'friend_request', null, null, '');
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status = 'pending' then perform public.notify(new.requester, new.addressee, 'friend_accept', null, null, '');
  end if;
  return new;
end $$;
drop trigger if exists friendship_notify on public.friendships;
create trigger friendship_notify after insert or update on public.friendships for each row execute function public.on_friendship();

create or replace function public.on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify((select user_id from public.posts where id = new.post_id), new.user_id, 'comment', new.post_id, null, new.body);
  return new;
end $$;
drop trigger if exists comment_notify on public.comments;
create trigger comment_notify after insert on public.comments for each row execute function public.on_comment();

create or replace function public.on_reaction() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify((select user_id from public.posts where id = new.post_id), new.user_id, 'reaction', new.post_id, null, new.kind);
  return new;
end $$;
drop trigger if exists reaction_notify on public.reactions;
create trigger reaction_notify after insert on public.reactions for each row execute function public.on_reaction();

create or replace function public.on_round_member() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds;
begin
  select * into r from public.live_rounds where id = new.round_id;
  if tg_op = 'INSERT' and new.status = 'joined' then perform public.notify(r.host, new.user_id, 'joined', null, new.round_id, r.course);   -- joined from a round link
  elsif tg_op = 'INSERT' then perform public.notify(new.user_id, r.host, 'invite', null, new.round_id, r.course);
  elsif tg_op = 'UPDATE' and new.status = 'joined' and old.status <> 'joined' then perform public.notify(r.host, new.user_id, 'joined', null, new.round_id, r.course);
  end if;
  return new;
end $$;
drop trigger if exists round_member_notify on public.round_members;
create trigger round_member_notify after insert or update on public.round_members for each row execute function public.on_round_member();


-- 11) When the host finishes a round, everyone invited gets its summary
create or replace function public.on_round_finished() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'finished' and old.status is distinct from 'finished' then
    insert into public.notifications (user_id, actor, actor_name, kind, round_id, body)
    select m.user_id, new.host, coalesce((select display_name from public.profiles where id = new.host), ''), 'round_final', new.id, new.course
    from public.round_members m
    where m.round_id = new.id and m.status <> 'declined' and m.user_id <> new.host;
  end if;
  return new;
end $$;
drop trigger if exists round_finished_notify on public.live_rounds;
create trigger round_finished_notify after update on public.live_rounds for each row execute function public.on_round_finished();


-- 12) Share links
-- Round links: anyone with a round's link can watch it, and people with accounts can join it
alter table public.live_rounds add column if not exists share_code text;
update public.live_rounds set share_code = substr(md5(gen_random_uuid()::text), 1, 12) where share_code is null;
alter table public.live_rounds alter column share_code set default substr(md5(gen_random_uuid()::text), 1, 12);
create unique index if not exists live_rounds_share_code on public.live_rounds (share_code);

-- (round_by_code is defined in section 13)

create or replace function public.join_round_by_code(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into r from public.live_rounds where share_code = code and length(coalesce(code, '')) >= 10;
  if r.id is null then raise exception 'That round link is no longer valid'; end if;
  if r.host <> auth.uid() then
    insert into public.round_members (round_id, user_id, status) values (r.id, auth.uid(), 'joined')
    on conflict (round_id, user_id) do update set status = 'joined';
  end if;
  return r.id;
end $$;
revoke execute on function public.join_round_by_code(text) from public, anon;
grant execute on function public.join_round_by_code(text) to authenticated;

-- Invite links: whoever signs up from your link becomes your friend
create or replace function public.referrer_name(uname text) returns text
language sql stable security definer set search_path = public as $$
  select display_name from public.profiles where username = lower(trim(leading '@' from trim(coalesce(uname, ''))))
$$;
revoke execute on function public.referrer_name(text) from public;
grant execute on function public.referrer_name(text) to anon, authenticated;

create or replace function public.accept_referral(uname text) returns text
language plpgsql security definer set search_path = public as $$
declare ref uuid; nm text; me uuid := auth.uid();
begin
  if me is null then return null; end if;
  select id, display_name into ref, nm from public.profiles where username = lower(trim(leading '@' from trim(coalesce(uname, ''))));
  if ref is null or ref = me then return null; end if;
  if exists (select 1 from public.friendships where least(requester, addressee) = least(ref, me) and greatest(requester, addressee) = greatest(ref, me)) then
    update public.friendships set status = 'accepted'
      where least(requester, addressee) = least(ref, me) and greatest(requester, addressee) = greatest(ref, me) and status = 'pending';
  else
    insert into public.friendships (requester, addressee, status) values (ref, me, 'accepted');
  end if;
  return nm;
end $$;
revoke execute on function public.accept_referral(text) from public, anon;
grant execute on function public.accept_referral(text) to authenticated;


-- 13) Instant updates and shared scoring
-- Instant updates: the database pushes new notifications, friends and invites to the app right away
do $$ begin
  begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.friendships;   exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.round_members; exception when duplicate_object then null; end;
end $$;

-- Every round gets three links: watch (share_code), keep score (score_code), edit (edit_code)
alter table public.live_rounds add column if not exists score_code text;
alter table public.live_rounds add column if not exists edit_code text;
alter table public.live_rounds add column if not exists setup_rev integer not null default 0;
alter table public.live_rounds add column if not exists join_code text;
update public.live_rounds set join_code = substr(md5(gen_random_uuid()::text), 1, 13) where join_code is null;
alter table public.live_rounds alter column join_code set default substr(md5(gen_random_uuid()::text), 1, 13);
create unique index if not exists live_rounds_join_code on public.live_rounds (join_code);
update public.live_rounds set score_code = substr(md5(gen_random_uuid()::text), 1, 14) where score_code is null;
update public.live_rounds set edit_code  = substr(md5(gen_random_uuid()::text), 1, 16) where edit_code is null;
alter table public.live_rounds alter column score_code set default substr(md5(gen_random_uuid()::text), 1, 14);
alter table public.live_rounds alter column edit_code  set default substr(md5(gen_random_uuid()::text), 1, 16);
create unique index if not exists live_rounds_score_code on public.live_rounds (score_code);
create unique index if not exists live_rounds_edit_code on public.live_rounds (edit_code);

-- Opening any of the three links: returns the round and what that link is allowed to do
drop function if exists public.round_by_code(text);
create function public.round_by_code(code text)
returns table (id uuid, course text, state jsonb, status text, updated_at timestamptz, role text, setup_rev integer)
language sql stable security definer set search_path = public as $$
  select r.id, r.course, r.state, r.status, r.updated_at,
         case when r.edit_code = code then 'edit' when r.score_code = code then 'score' when r.join_code = code then 'join' else 'view' end,
         r.setup_rev
  from public.live_rounds r
  where length(coalesce(code, '')) >= 10 and code in (r.share_code, r.score_code, r.edit_code, r.join_code)
$$;
revoke execute on function public.round_by_code(text) from public;
grant execute on function public.round_by_code(text) to anon, authenticated;

-- One score, one cell: two people entering scores at once never overwrite each other
create or replace function public.round_score(code text, pid text, hole integer, val integer) returns void
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds;
begin
  select * into r from public.live_rounds
    where length(coalesce(code, '')) >= 10 and code in (score_code, edit_code) and status = 'live';
  if r.id is null then raise exception 'This link can''t enter scores (the round may be over)'; end if;
  if hole < 0 or hole > 17 or (val is not null and (val < 1 or val > 15)) then raise exception 'Not a valid score'; end if;
  if coalesce(jsonb_typeof(r.state -> 'round' -> 'scores' -> pid), '') <> 'array' then raise exception 'That player isn''t in this round'; end if;
  update public.live_rounds
    set state = jsonb_set(state, array['round', 'scores', pid, hole::text], coalesce(to_jsonb(val), 'null'::jsonb)), updated_at = now()
    where id = r.id;
end $$;

-- Wolf picks (who the wolf chose on each hole) are part of keeping score too
create or replace function public.round_wolf(code text, hole integer, pick text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds; s jsonb;
begin
  select * into r from public.live_rounds
    where length(coalesce(code, '')) >= 10 and code in (score_code, edit_code) and status = 'live';
  if r.id is null then raise exception 'This link can''t enter scores (the round may be over)'; end if;
  if hole < 0 or hole > 17 then raise exception 'Not a valid hole'; end if;
  s := jsonb_set(r.state, '{round,wolf}', coalesce(r.state -> 'round' -> 'wolf', '{}'::jsonb));
  s := case when pick is null then s #- array['round', 'wolf', hole::text]
            else jsonb_set(s, array['round', 'wolf', hole::text], to_jsonb(pick)) end;
  update public.live_rounds set state = s, updated_at = now() where id = r.id;
end $$;

-- Setup (players, games, course): saved whole, but scores and wolf picks always come from the server copy.
-- base_rev is the version the sender last saw: a stale copy can't wipe out someone else's newer changes.
create or replace function public.round_merge(old_state jsonb, new_state jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_set(jsonb_set(jsonb_set(new_state, '{round,scores}',
           coalesce(new_state -> 'round' -> 'scores', '{}'::jsonb) || coalesce(old_state -> 'round' -> 'scores', '{}'::jsonb)),
         '{round,wolf}', coalesce(old_state -> 'round' -> 'wolf', '{}'::jsonb)),
         '{round,picks}', coalesce(old_state -> 'round' -> 'picks', '{}'::jsonb))
         || jsonb_build_object('joins', coalesce(old_state -> 'joins', '[]'::jsonb), 'outs', coalesce(old_state -> 'outs', '[]'::jsonb), 'votes', coalesce(old_state -> 'votes', '{}'::jsonb))
$$;
create or replace function public.round_setup_part(s jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select s #- '{joins}' #- '{outs}' #- '{votes}' #- '{round,scores}' #- '{round,wolf}' #- '{round,picks}' #- '{round,hole}' #- '{round,liveId}' #- '{round,shareCode}' #- '{round,codes}'
$$;

-- Editors (edit link)
create or replace function public.round_setup(code text, new_state jsonb, base_rev integer) returns integer
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds; m jsonb;
begin
  select * into r from public.live_rounds where length(coalesce(code, '')) >= 10 and edit_code = code and status = 'live';
  if r.id is null then raise exception 'This link can''t change the setup (the round may be over)'; end if;
  if base_rev <> r.setup_rev then return -1; end if;   -- someone changed it first: reload and try again
  m := public.round_merge(r.state, new_state);
  m := jsonb_set(m, '{host}', coalesce(r.state -> 'host', '""'::jsonb));
  update public.live_rounds set state = m, setup_rev = setup_rev + 1, course = coalesce(m -> 'round' ->> 'courseName', course), updated_at = now()
    where id = r.id;
  return r.setup_rev + 1;
end $$;

-- The host's app saving its copy
create or replace function public.round_publish(rid uuid, new_state jsonb, base_rev integer) returns integer
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds; m jsonb;
begin
  select * into r from public.live_rounds where id = rid and host = auth.uid();
  if r.id is null then raise exception 'Not your round'; end if;
  if base_rev <> r.setup_rev then return -1; end if;   -- an editor changed it: the host's app reloads first
  m := public.round_merge(r.state, new_state);
  if public.round_setup_part(m) is distinct from public.round_setup_part(r.state) then
    update public.live_rounds set state = m, setup_rev = setup_rev + 1, course = coalesce(m -> 'round' ->> 'courseName', course), updated_at = now() where id = r.id;
    return r.setup_rev + 1;
  end if;
  return r.setup_rev;
end $$;

revoke execute on function public.round_score(text, text, integer, integer) from public;
revoke execute on function public.round_wolf(text, integer, text) from public;
revoke execute on function public.round_setup(text, jsonb, integer) from public;
revoke execute on function public.round_publish(uuid, jsonb, integer) from public, anon;
grant execute on function public.round_score(text, text, integer, integer) to anon, authenticated;
grant execute on function public.round_wolf(text, integer, text) to anon, authenticated;
grant execute on function public.round_setup(text, jsonb, integer) to anon, authenticated;
grant execute on function public.round_publish(uuid, jsonb, integer) to authenticated;


-- 14) Per-game picks: each game's Wolf partner and Bingo Bango Bongo winners, one key per game and hole
--     (so two groups playing Wolf in a multi-group round never overwrite each other)
create or replace function public.round_pick(code text, k text, pick text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds; s jsonb;
begin
  select * into r from public.live_rounds
    where length(coalesce(code, '')) >= 10 and code in (score_code, edit_code) and status = 'live';
  if r.id is null then raise exception 'This link can''t enter scores (the round may be over)'; end if;
  if k !~ '^[wb]:[A-Za-z0-9_-]{1,40}:([0-9]|1[0-7])(:(bingo|bango|bongo))?$' or length(coalesce(pick, '')) > 40 then raise exception 'Not a valid pick'; end if;
  s := jsonb_set(r.state, '{round,picks}', coalesce(r.state -> 'round' -> 'picks', '{}'::jsonb));
  s := case when pick is null then s #- array['round', 'picks', k] else jsonb_set(s, array['round', 'picks', k], to_jsonb(pick)) end;
  update public.live_rounds set state = s, updated_at = now() where id = r.id;
end $$;
revoke execute on function public.round_pick(text, text, text) from public;
grant execute on function public.round_pick(text, text, text) to anon, authenticated;


-- 15) Invite links: people add themselves to a round's player list (the host's app picks them up)
drop function if exists public.round_add_player(text, text, numeric, text);   -- replaced by the version with a GHIN number
-- Add yourself with the invite link, before or during the round. pclaim takes over a stand-in the host
-- put on the card (a player with no account yet): the spot and its scores become yours.
drop function if exists public.round_add_player(text, text, numeric, text, text);
create or replace function public.round_add_player(code text, pname text, pindex numeric, pvenmo text, pghin text default '', pclaim text default null) returns text
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds; pid text; me uuid := auth.uid(); j jsonb; nm text := left(trim(coalesce(pname, '')), 40);
begin
  select * into r from public.live_rounds where length(coalesce(code, '')) >= 10 and join_code = code and status = 'live';
  if r.id is null then raise exception 'This invite link isn''t valid anymore'; end if;
  if nm = '' then raise exception 'Add your name'; end if;
  if pindex is not null and (pindex < -10 or pindex > 54) then raise exception 'Handicap index should be between +10 and 54'; end if;
  j := coalesce(r.state -> 'joins', '[]'::jsonb);
  if jsonb_array_length(j) >= 24 then raise exception 'This round is full'; end if;
  if me is not null then
    select x ->> 'id' into pid from jsonb_array_elements(j) x where x ->> 'friendId' = me::text limit 1;
    if pid is not null then return pid; end if;
  end if;
  if pclaim is not null then
    if not exists (select 1 from jsonb_array_elements(coalesce(r.state -> 'players', '[]'::jsonb)) p
                   where p ->> 'id' = pclaim and coalesce(p ->> 'friendId', '') = '' and pclaim <> coalesce(r.state ->> 'hostId', '')) then
      raise exception 'That spot is already taken. Join as a new player instead.'; end if;
    if exists (select 1 from jsonb_array_elements(j) x where x ->> 'claims' = pclaim) then
      raise exception 'Someone already took that spot. Join as a new player instead.'; end if;
  end if;
  pid := 'j' || substr(md5(gen_random_uuid()::text), 1, 8);
  update public.live_rounds
    set state = jsonb_set(state, '{joins}', j || jsonb_build_array(jsonb_build_object('id', pid, 'name', nm, 'index', pindex,
                'venmo', left(coalesce(pvenmo, ''), 40), 'ghin', left(regexp_replace(coalesce(pghin, ''), '\D', '', 'g'), 10), 'friendId', me, 'claims', pclaim))), updated_at = now()
    where id = r.id;
  if me is not null and me <> r.host then
    insert into public.round_members (round_id, user_id, status) values (r.id, me, 'joined')
    on conflict (round_id, user_id) do update set status = 'joined';
  elsif me is null then   -- a guest without an account: tell the host directly
    insert into public.notifications (user_id, actor, actor_name, kind, round_id, body) values (r.host, null, nm, 'joined', r.id, coalesce(r.course, ''));
  end if;
  return coalesce(pclaim, pid);
end $$;
revoke execute on function public.round_add_player(text, text, numeric, text, text, text) from public;
grant execute on function public.round_add_player(text, text, numeric, text, text, text) to anon, authenticated;

-- Score editors: the host ticks "Allowed to edit scores" for players with accounts; their phones get the
-- score-keeping link for this round (nobody else does)
create or replace function public.round_editor_code(rid uuid) returns text
language sql stable security definer set search_path = public as $$
  select r.score_code from public.live_rounds r
  where r.id = rid and r.status = 'live' and auth.uid() is not null and (r.host = auth.uid() or exists (
    select 1 from jsonb_array_elements(coalesce(r.state -> 'players', '[]'::jsonb)) p
    where p ->> 'friendId' = auth.uid()::text and coalesce(r.state -> 'round' -> 'editors', '[]'::jsonb) ? (p ->> 'id')))
$$;
revoke execute on function public.round_editor_code(uuid) from public, anon;
grant execute on function public.round_editor_code(uuid) to authenticated;


-- 16) Scheduled rounds: "Can't make it" from the invite page (the host sees who's out)
create or replace function public.round_decline(code text, pname text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds; me uuid := auth.uid(); o jsonb; nm text := left(trim(coalesce(pname, '')), 30);
begin
  select * into r from public.live_rounds where length(coalesce(code, '')) >= 10 and join_code = code and status = 'live';
  if r.id is null then raise exception 'This invite link isn''t valid anymore'; end if;
  if nm = '' then raise exception 'Add your name'; end if;
  o := coalesce(r.state -> 'outs', '[]'::jsonb);
  if jsonb_array_length(o) >= 40 then return; end if;
  if exists (select 1 from jsonb_array_elements(o) x where (me is not null and x ->> 'friendId' = me::text) or lower(x ->> 'name') = lower(nm)) then return; end if;
  update public.live_rounds set state = jsonb_set(state, '{outs}', o || jsonb_build_array(jsonb_build_object('name', nm, 'friendId', me))), updated_at = now() where id = r.id;
  if me is null then
    insert into public.notifications (user_id, actor, actor_name, kind, round_id, body) values (r.host, null, nm, 'declined', r.id, coalesce(r.course, ''));
  else
    perform public.notify(r.host, me, 'declined', null, r.id, r.course);
  end if;
end $$;
revoke execute on function public.round_decline(text, text) from public;
grant execute on function public.round_decline(text, text) to anon, authenticated;



-- 17) Groups: your regular foursome, family, league…
--     Members see each other's name, handicap index and Venmo, and the owner (or any member)
--     can invite friends from the app or share a join link.
create table if not exists public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 40),
  owner       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  invite_code text not null unique default substr(md5(gen_random_uuid()::text), 1, 12),
  created_at  timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id   uuid not null references public.groups (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'invited' check (status in ('invited', 'joined')),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user on public.group_members (user_id);
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.notifications add column if not exists group_id uuid references public.groups (id) on delete cascade;

-- Am I in this group? (security definer so the policies below don't loop back on themselves)
create or replace function public.in_group(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = g and user_id = auth.uid() and status = 'joined')
$$;
create or replace function public.invited_to(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = g and user_id = auth.uid())
$$;

drop policy if exists "See my groups" on public.groups;
drop policy if exists "Rename my groups" on public.groups;
drop policy if exists "Delete my groups" on public.groups;
create policy "See my groups"    on public.groups for select to authenticated using (owner = (select auth.uid()) or public.invited_to(id));
create policy "Rename my groups" on public.groups for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "Delete my groups" on public.groups for delete to authenticated using (owner = (select auth.uid()));

drop policy if exists "See group members" on public.group_members;
drop policy if exists "Accept my invite" on public.group_members;
drop policy if exists "Leave or remove" on public.group_members;
create policy "See group members" on public.group_members for select to authenticated using (user_id = (select auth.uid()) or public.in_group(group_id));
create policy "Accept my invite"  on public.group_members for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and status = 'joined');
create policy "Leave or remove"   on public.group_members for delete to authenticated using (
  user_id = (select auth.uid()) or exists (select 1 from public.groups g where g.id = group_id and g.owner = (select auth.uid())));

-- Group members can see each other's profile (name, index, Venmo), same as friends
-- Profiles: yourself, friends, and people who have joined a group you've joined (not just invited)
drop policy if exists "See own and friends' profiles" on public.profiles;
create policy "See own and friends' profiles" on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or exists (select 1 from public.friendships f where f.status = 'accepted' and (
      (f.requester = (select auth.uid()) and f.addressee = profiles.id) or
      (f.addressee = (select auth.uid()) and f.requester = profiles.id)))
  or exists (select 1 from public.group_members a join public.group_members b on b.group_id = a.group_id
      where a.user_id = (select auth.uid()) and a.status = 'joined' and b.user_id = profiles.id and b.status = 'joined'));

-- Names (only) of people invited to groups you've joined, since their full profile stays hidden until they join
create or replace function public.group_invitee_names(gids uuid[]) returns table (id uuid, display_name text, username text)
language sql stable security definer set search_path = public as $$
  select distinct p.id, p.display_name, p.username from public.group_members m join public.profiles p on p.id = m.user_id
  where m.group_id = any(gids) and m.status = 'invited' and public.in_group(m.group_id)
$$;
revoke execute on function public.group_invitee_names(uuid[]) from public, anon;
grant  execute on function public.group_invitee_names(uuid[]) to authenticated;

create or replace function public.group_create(gname text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid; me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if length(trim(coalesce(gname, ''))) = 0 then raise exception 'Give the group a name'; end if;
  if (select count(*) from public.groups where owner = me) >= 30 then raise exception 'You have a lot of groups already'; end if;
  insert into public.groups (name, owner) values (left(trim(gname), 40), me) returning id into g;
  insert into public.group_members (group_id, user_id, status) values (g, me, 'joined');
  return g;
end $$;

-- Invite a friend who's on Strokes (any member can)
create or replace function public.group_invite(gid uuid, friend uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); gname text;
begin
  if not public.in_group(gid) then raise exception 'You''re not in this group'; end if;
  if not exists (select 1 from public.friendships f where f.status = 'accepted' and
      ((f.requester = me and f.addressee = friend) or (f.addressee = me and f.requester = friend))) then
    raise exception 'You can only invite your friends. Share the group link instead.'; end if;
  if (select count(*) from public.group_members where group_id = gid) >= 40 then raise exception 'This group is full'; end if;
  insert into public.group_members (group_id, user_id, status, invited_by) values (gid, friend, 'invited', me)
    on conflict (group_id, user_id) do nothing;
  if found then
    select name into gname from public.groups where id = gid;
    insert into public.notifications (user_id, actor, actor_name, kind, group_id, body)
      values (friend, me, coalesce((select display_name from public.profiles where id = me), ''), 'group_invite', gid, gname);
  end if;
end $$;

-- The invite page: what group is this link for? (works signed out, shows only the name and size)
create or replace function public.group_by_code(code text)
returns table (id uuid, name text, owner_name text, members int, mine boolean)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, coalesce(p.display_name, ''),
    (select count(*)::int from public.group_members m where m.group_id = g.id and m.status = 'joined'),
    exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid() and m.status = 'joined')
  from public.groups g left join public.profiles p on p.id = g.owner
  where length(coalesce(code, '')) >= 10 and g.invite_code = code
$$;

-- Join from a group link
create or replace function public.join_group_by_code(code text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g public.groups;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select * into g from public.groups where length(coalesce(code, '')) >= 10 and invite_code = code;
  if g.id is null then raise exception 'This group link isn''t valid anymore'; end if;
  if (select count(*) from public.group_members where group_id = g.id) >= 40 then raise exception 'This group is full'; end if;
  insert into public.group_members (group_id, user_id, status) values (g.id, me, 'joined')
    on conflict (group_id, user_id) do update set status = 'joined';
  if me <> g.owner then
    insert into public.notifications (user_id, actor, actor_name, kind, group_id, body)
      values (g.owner, me, coalesce((select display_name from public.profiles where id = me), ''), 'group_join', g.id, g.name);
  end if;
  return g.name;
end $$;

-- A new link (the old one stops working), owner only
create or replace function public.group_new_link(gid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text := substr(md5(gen_random_uuid()::text), 1, 12);
begin
  update public.groups set invite_code = c where id = gid and owner = auth.uid();
  if not found then raise exception 'Only the group''s owner can do that'; end if;
  return c;
end $$;

revoke execute on function public.in_group(uuid), public.invited_to(uuid) from public, anon;
grant execute on function public.in_group(uuid), public.invited_to(uuid) to authenticated;
revoke execute on function public.group_create(text), public.group_invite(uuid, uuid), public.join_group_by_code(text), public.group_new_link(uuid) from public, anon;
grant execute on function public.group_create(text), public.group_invite(uuid, uuid), public.join_group_by_code(text), public.group_new_link(uuid) to authenticated;
revoke execute on function public.group_by_code(text) from public;
grant execute on function public.group_by_code(text) to anon, authenticated;

-- Live updates for the Social tab
do $$ begin
  alter publication supabase_realtime add table public.group_members;
exception when others then null; end $$;


-- 18) Delete my account: removes the sign-in and everything tied to it
--     (profile, saved app data, friendships, posts, comments, reactions, rounds you host,
--      groups you own, group memberships, notifications, phone-alert subscriptions).
--     Every table links to auth.users with "on delete cascade", so one delete clears it all.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  delete from auth.users where id = me;
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- 19) People you may know: people you've played with, group-mates and friends of friends who aren't
-- your friends yet (and have no request pending either way). Name and username only.
create or replace function public.people_you_may_know()
returns table (id uuid, display_name text, username text, reason text)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid),
  linked as (select case when f.requester = me.uid then f.addressee else f.requester end as other
             from public.friendships f, me where me.uid in (f.requester, f.addressee)),
  friends as (select case when f.requester = me.uid then f.addressee else f.requester end as fid
              from public.friendships f, me where f.status = 'accepted' and me.uid in (f.requester, f.addressee)),
  my_rounds as (select r.id from public.live_rounds r, me where r.host = me.uid
                union select m.round_id from public.round_members m, me where m.user_id = me.uid and m.status = 'joined'),
  played as (select x.user_id as other, 1 as pri, 'Played a round with you' as why, 0::bigint as n from (
               select m.round_id, m.user_id from public.round_members m where m.status = 'joined'
               union select r.id, r.host from public.live_rounds r) x
             where x.round_id in (select id from my_rounds)),
  grouped as (select b.user_id as other, 2 as pri, 'In your group ' || min(g.name) as why, 0::bigint as n
              from public.group_members a join public.group_members b on b.group_id = a.group_id
              join public.groups g on g.id = a.group_id, me
              where a.user_id = me.uid and a.status = 'joined' and b.status = 'joined' group by b.user_id),
  fof as (select case when f.requester = fr.fid then f.addressee else f.requester end as other, 3 as pri, '' as why, count(*) as n
          from friends fr join public.friendships f on f.status = 'accepted' and fr.fid in (f.requester, f.addressee)
          group by 1),
  pick as (select distinct on (c.other) c.* from (select * from played union all select * from grouped union all select * from fof) c
           order by c.other, c.pri)
  select p.id, p.display_name, p.username,
         case when k.pri = 3 then k.n || ' mutual friend' || case when k.n = 1 then '' else 's' end else k.why end
  from pick k join public.profiles p on p.id = k.other, me
  where k.other <> me.uid and k.other not in (select other from linked) and (k.pri < 3 or p.findable)
  order by k.pri, k.n desc, p.display_name
  limit 8
$$;
revoke execute on function public.people_you_may_know() from public, anon;
grant  execute on function public.people_you_may_know() to authenticated;

-- 20) Leagues: multi-round, self-run. The commissioner (owner) picks the scoring; members' finished
--     rounds that were marked for the league post a score row each. Everyone in the league sees the
--     leaderboard: names, usernames, indexes and league scores (not Venmo or GHIN).
create table if not exists public.leagues (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 40),
  owner       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  settings    jsonb not null default '{}'::jsonb,
  invite_code text not null unique default substr(md5(gen_random_uuid()::text), 1, 12),
  created_at  timestamptz not null default now()
);
create table if not exists public.league_members (
  league_id  uuid not null references public.leagues (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'invited' check (status in ('invited', 'joined')),
  created_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index if not exists league_members_user on public.league_members (user_id);
create table if not exists public.league_scores (
  id         uuid primary key default gen_random_uuid(),
  league_id  uuid not null references public.leagues (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  round_ref  text not null,
  played_on  date not null default current_date,
  course     text not null default '' check (length(course) <= 80),
  holes      int not null check (holes between 1 and 18),
  gross      int check (gross between 1 and 200),
  net        int check (net between -20 and 200),
  points     int check (points between 0 and 108),
  gross_points int check (gross_points between 0 and 108),
  course_hcp int,
  posted_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (league_id, user_id, round_ref)
);
alter table public.league_scores add column if not exists gross_points int check (gross_points between 0 and 108);
create index if not exists league_scores_league on public.league_scores (league_id, played_on);
grant select, insert, update, delete on public.leagues, public.league_members, public.league_scores to authenticated;
alter table public.leagues enable row level security;
alter table public.league_members enable row level security;
alter table public.league_scores enable row level security;
alter table public.notifications add column if not exists league_id uuid references public.leagues (id) on delete cascade;

create or replace function public.in_league(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.league_members where league_id = l and user_id = auth.uid() and status = 'joined')
$$;
create or replace function public.invited_to_league(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.league_members where league_id = l and user_id = auth.uid())
$$;
create or replace function public.league_owner(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.leagues where id = l and owner = auth.uid())
$$;

drop policy if exists "See my leagues" on public.leagues;
drop policy if exists "Edit my leagues" on public.leagues;
drop policy if exists "Delete my leagues" on public.leagues;
create policy "See my leagues"    on public.leagues for select to authenticated using (owner = (select auth.uid()) or public.invited_to_league(id));
create policy "Edit my leagues"   on public.leagues for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "Delete my leagues" on public.leagues for delete to authenticated using (owner = (select auth.uid()));

drop policy if exists "See league members" on public.league_members;
drop policy if exists "Accept league invite" on public.league_members;
drop policy if exists "Leave or remove from league" on public.league_members;
create policy "See league members"   on public.league_members for select to authenticated using (user_id = (select auth.uid()) or public.in_league(league_id));
create policy "Accept league invite" on public.league_members for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and status = 'joined');
create policy "Leave or remove from league" on public.league_members for delete to authenticated using (user_id = (select auth.uid()) or public.league_owner(league_id));

-- Scores: members see them all; you can post for yourself or another member you played with; the
-- poster, the player or the commissioner can remove one
drop policy if exists "See league scores" on public.league_scores;
drop policy if exists "Post league scores" on public.league_scores;
drop policy if exists "Fix league scores" on public.league_scores;
drop policy if exists "Remove league scores" on public.league_scores;
create policy "See league scores"  on public.league_scores for select to authenticated using (public.in_league(league_id));
create policy "Post league scores" on public.league_scores for insert to authenticated with check (
  public.in_league(league_id) and posted_by = (select auth.uid())
  and exists (select 1 from public.league_members m where m.league_id = league_scores.league_id and m.user_id = league_scores.user_id and m.status = 'joined'));
create policy "Fix league scores" on public.league_scores for update to authenticated
  using (posted_by = (select auth.uid()) or public.league_owner(league_id)) with check (public.in_league(league_id));
create policy "Remove league scores" on public.league_scores for delete to authenticated using (
  posted_by = (select auth.uid()) or user_id = (select auth.uid()) or public.league_owner(league_id));

-- Who's in the league: name, username and index for members and invitees (for the leaderboard)
create or replace function public.league_people(lids uuid[])
returns table (league_id uuid, id uuid, display_name text, username text, handicap_index numeric, status text)
language sql stable security definer set search_path = public as $$
  select m.league_id, p.id, p.display_name, p.username, p.handicap_index, m.status
  from public.league_members m join public.profiles p on p.id = m.user_id
  where m.league_id = any(lids) and public.in_league(m.league_id)
$$;

create or replace function public.league_create(lname text, lsettings jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare l uuid; me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if length(trim(coalesce(lname, ''))) = 0 then raise exception 'Give the league a name'; end if;
  if (select count(*) from public.leagues where owner = me) >= 20 then raise exception 'You have a lot of leagues already'; end if;
  insert into public.leagues (name, owner, settings) values (left(trim(lname), 40), me, coalesce(lsettings, '{}'::jsonb)) returning id into l;
  insert into public.league_members (league_id, user_id, status) values (l, me, 'joined');
  return l;
end $$;

-- The commissioner invites friends who are on Strokes (others join with the league link)
create or replace function public.league_invite(lid uuid, friend uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); lname text;
begin
  if not public.league_owner(lid) then raise exception 'Only the commissioner can invite people'; end if;
  if not exists (select 1 from public.friendships f where f.status = 'accepted' and
      ((f.requester = me and f.addressee = friend) or (f.addressee = me and f.requester = friend))) then
    raise exception 'You can only invite your friends. Share the league link instead.'; end if;
  if (select count(*) from public.league_members where league_id = lid) >= 100 then raise exception 'This league is full'; end if;
  insert into public.league_members (league_id, user_id, status) values (lid, friend, 'invited') on conflict (league_id, user_id) do nothing;
  if found then
    select name into lname from public.leagues where id = lid;
    insert into public.notifications (user_id, actor, actor_name, kind, league_id, body)
      values (friend, me, coalesce((select display_name from public.profiles where id = me), ''), 'league_invite', lid, lname);
  end if;
end $$;

create or replace function public.league_by_code(code text)
returns table (id uuid, name text, owner_name text, members int, mine boolean)
language sql stable security definer set search_path = public as $$
  select l.id, l.name, coalesce(p.display_name, ''),
    (select count(*)::int from public.league_members m where m.league_id = l.id and m.status = 'joined'),
    exists (select 1 from public.league_members m where m.league_id = l.id and m.user_id = auth.uid() and m.status = 'joined')
  from public.leagues l left join public.profiles p on p.id = l.owner
  where length(coalesce(code, '')) >= 10 and l.invite_code = code
$$;

create or replace function public.join_league_by_code(code text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); l public.leagues;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select * into l from public.leagues where length(coalesce(code, '')) >= 10 and invite_code = code;
  if l.id is null then raise exception 'This league link isn''t valid anymore'; end if;
  if (select count(*) from public.league_members where league_id = l.id) >= 100 then raise exception 'This league is full'; end if;
  insert into public.league_members (league_id, user_id, status) values (l.id, me, 'joined')
    on conflict (league_id, user_id) do update set status = 'joined';
  if me <> l.owner then
    insert into public.notifications (user_id, actor, actor_name, kind, league_id, body)
      values (l.owner, me, coalesce((select display_name from public.profiles where id = me), ''), 'league_join', l.id, l.name);
  end if;
  return l.name;
end $$;

create or replace function public.league_new_link(lid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text := substr(md5(gen_random_uuid()::text), 1, 12);
begin
  update public.leagues set invite_code = c where id = lid and owner = auth.uid();
  if not found then raise exception 'Only the commissioner can do that'; end if;
  return c;
end $$;

revoke execute on function public.in_league(uuid), public.invited_to_league(uuid), public.league_owner(uuid), public.league_people(uuid[]),
  public.league_create(text, jsonb), public.league_invite(uuid, uuid), public.join_league_by_code(text), public.league_new_link(uuid) from public, anon;
grant execute on function public.in_league(uuid), public.invited_to_league(uuid), public.league_owner(uuid), public.league_people(uuid[]),
  public.league_create(text, jsonb), public.league_invite(uuid, uuid), public.join_league_by_code(text), public.league_new_link(uuid) to authenticated;
revoke execute on function public.league_by_code(text) from public;
grant execute on function public.league_by_code(text) to anon, authenticated;
do $$ begin
  alter publication supabase_realtime add table public.league_scores;
exception when others then null; end $$;

-- 21) Game votes for scheduled rounds: after saying "I'm in", each player picks the games they'd like
--     from the host's shortlist (round.sched.vote). The host sees the tally.
create or replace function public.round_vote(code text, pid text, picks text[]) returns void
language plpgsql security definer set search_path = public as $$
declare r public.live_rounds; opts jsonb; p text;
begin
  select * into r from public.live_rounds where length(coalesce(code, '')) >= 10 and join_code = code and status = 'live';
  if r.id is null then raise exception 'This invite link isn''t valid anymore'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(r.state -> 'joins', '[]'::jsonb)) x where x ->> 'id' = pid or x ->> 'claims' = pid) then
    raise exception 'Say you''re in first, then vote'; end if;
  opts := coalesce(r.state -> 'round' -> 'sched' -> 'vote', '[]'::jsonb);
  if jsonb_array_length(opts) = 0 then raise exception 'The host isn''t taking votes for this round'; end if;
  if coalesce(array_length(picks, 1), 0) > 6 then raise exception 'Pick up to 6 games'; end if;
  foreach p in array coalesce(picks, '{}') loop
    if not opts ? p then raise exception 'That game isn''t on the list'; end if;
  end loop;
  update public.live_rounds set state = jsonb_set(state, '{votes}', coalesce(state -> 'votes', '{}'::jsonb) || jsonb_build_object(pid, to_jsonb(coalesce(picks, '{}')))), updated_at = now()
    where id = r.id;
end $$;
revoke execute on function public.round_vote(text, text, text[]) from public;
grant execute on function public.round_vote(text, text, text[]) to anon, authenticated;
