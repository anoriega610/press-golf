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
  insert into public.profiles (id, display_name) values (new.id, coalesce(nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Golfer'))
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
  select p.id, p.display_name, p.username
  from public.profiles p join auth.users u on u.id = p.id
  where p.id <> auth.uid()
    and length(trim(q)) >= 3
    and (p.username = lower(trim(leading '@' from trim(q)))
         or lower(u.email) = lower(trim(q))
         or (length(regexp_replace(q, '\D', '', 'g')) >= 10
             and u.phone in (regexp_replace(q, '\D', '', 'g'), '1' || regexp_replace(q, '\D', '', 'g'))))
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

create or replace function public.round_by_code(code text)
returns table (id uuid, course text, state jsonb, status text, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.course, r.state, r.status, r.updated_at from public.live_rounds r
  where length(coalesce(code, '')) >= 10 and r.share_code = code
$$;
revoke execute on function public.round_by_code(text) from public;
grant execute on function public.round_by_code(text) to anon, authenticated;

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

