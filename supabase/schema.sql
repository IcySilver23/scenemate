-- SceneMate — Supabase / PostgreSQL schema
-- Run this once in the Supabase SQL editor (or with `supabase db push`).
-- It creates tables, row-level security, realtime for sessions, profiles and couples, profile bootstrap,
-- and the security-definer RPCs used by src/lib/supabaseBackend.ts.
--
-- Private data model:
--   profiles        one row per auth user (taste profile stored as JSONB)
--   couples         one row per pair (shared watchlist, joint history, successes)
--   couple_invites  short-lived codes to connect two accounts
--   sessions        synchronized movie nights (filters, swipes, reveal result)
--
-- The browser only ever uses the Supabase anon key. RLS below enforces that a
-- user can read only their own profile, their partner's profile, their couple,
-- and sessions they are a member of.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  display_name text not null default 'Movie fan',
  onboarding_complete boolean not null default false,
  region text not null default 'US',
  timezone text not null default 'UTC',
  evaluation_consent boolean not null default false,
  taste jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists timezone text not null default 'UTC';
alter table public.profiles add column if not exists evaluation_consent boolean not null default false;

create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  member_a uuid not null references public.profiles(id) on delete cascade,
  member_b uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  shared_watchlist jsonb not null default '[]'::jsonb,
  joint_watched jsonb not null default '[]'::jsonb,
  successful jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint couples_members_differ check (member_b is null or member_a <> member_b)
);

-- A user can be in only one couple. member_a is unique; a partial unique index
-- on member_b prevents a user from joining two couples at once.
create unique index if not exists couples_member_a_key on public.couples (member_a);
create unique index if not exists couples_member_b_key on public.couples (member_b) where member_b is not null;

create table if not exists public.couple_invites (
  code text primary key,
  couple_id uuid not null references public.couples(id) on delete cascade,
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  used_at timestamptz,
  used_by uuid references public.profiles(id) on delete set null
);

create index if not exists couple_invites_couple_idx on public.couple_invites (couple_id);
create index if not exists couple_invites_inviter_idx on public.couple_invites (inviter_id);

create table if not exists public.sessions (
  id uuid primary key,
  code text not null unique,
  host_id uuid not null references public.profiles(id) on delete cascade,
  couple_id uuid references public.couples(id) on delete set null,
  member_ids jsonb not null default '[]'::jsonb,
  mode text not null default 'couple' check (mode in ('couple', 'solo', 'same_device')),
  status text not null default 'lobby' check (status in ('lobby', 'swiping', 'ready', 'revealed', 'confirmed', 'needs_choice')),
  filters jsonb not null default '{}'::jsonb,
  participants jsonb not null default '{}'::jsonb,
  swipes jsonb not null default '[]'::jsonb,
  catalog jsonb,
  selected_movie_id text,
  alternatives jsonb not null default '[]'::jsonb,
  shortlist jsonb not null default '[]'::jsonb,
  result jsonb,
  confirmations jsonb not null default '[]'::jsonb,
  surprise boolean not null default false,
  weights jsonb,
  reopened_at_swipes integer,
  undo_count integer not null default 0,
  evaluation_log jsonb,
  scheduled_for timestamptz,
  scheduled_by uuid references public.profiles(id) on delete set null,
  scheduled_time_zones jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.sessions add column if not exists scheduled_for timestamptz;
alter table public.sessions add column if not exists scheduled_by uuid references public.profiles(id) on delete set null;
alter table public.sessions add column if not exists scheduled_time_zones jsonb not null default '{}'::jsonb;
alter table public.sessions add column if not exists undo_count integer not null default 0;
alter table public.sessions add column if not exists evaluation_log jsonb;

create index if not exists sessions_updated_idx on public.sessions (updated_at desc);
create index if not exists sessions_host_idx on public.sessions (host_id);
create index if not exists sessions_couple_idx on public.sessions (couple_id);

-- Browser push subscriptions for optional closed-app notifications.
-- Each browser endpoint belongs to one signed-in user. Only the owner can manage rows.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- True when the signed-in user's id appears in a JSONB array of user ids.
create or replace function public.is_session_member(p_members jsonb)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from jsonb_array_elements_text(coalesce(p_members, '[]'::jsonb)) as m(uid)
      where m.uid = auth.uid()::text
    );
$$;

-- True when the signed-in user is a member of the couple (either side).
create or replace function public.is_couple_member(p_couple_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1 from public.couples c
      where c.id = p_couple_id
        and (c.member_a = auth.uid() or c.member_b = auth.uid())
    );
$$;

-- Create a profile row automatically for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      nullif(new.raw_user_meta_data->>'display_name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Movie fan'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.couples enable row level security;
alter table public.couple_invites enable row level security;
alter table public.sessions enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_own" on public.push_subscriptions;
create policy "push_subscriptions_own"
  on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- profiles: read your own row and your connected partner's row; edit only your own.
drop policy if exists "profiles_select_self_or_partner" on public.profiles;
create policy "profiles_select_self_or_partner"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1 from public.couples c
      where (c.member_a = auth.uid() and c.member_b = profiles.id)
         or (c.member_b = auth.uid() and c.member_a = profiles.id)
    )
  );

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self"
  on public.profiles for insert to authenticated
  with check (id = auth.uid());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- couples: only the two members can read or update. Creation is limited to a
-- pending couple owned by the caller; joining uses join_couple_with_code().
drop policy if exists "couples_select_member" on public.couples;
create policy "couples_select_member"
  on public.couples for select to authenticated
  using (member_a = auth.uid() or member_b = auth.uid());

drop policy if exists "couples_insert_own_pending" on public.couples;
create policy "couples_insert_own_pending"
  on public.couples for insert to authenticated
  with check (member_a = auth.uid() and created_by = auth.uid() and member_b is null);

drop policy if exists "couples_update_member" on public.couples;
create policy "couples_update_member"
  on public.couples for update to authenticated
  using (member_a = auth.uid() or member_b = auth.uid())
  with check (member_a = auth.uid() or member_b = auth.uid());

-- couple invites: the inviter manages their own codes. Redeeming happens only
-- through the security-definer RPC, so invite codes cannot be enumerated.
drop policy if exists "couple_invites_manage_own" on public.couple_invites;
create policy "couple_invites_manage_own"
  on public.couple_invites for all to authenticated
  using (inviter_id = auth.uid())
  with check (inviter_id = auth.uid() and public.is_couple_member(couple_id));

-- sessions: only members can read, create or update. Deletes are not allowed
-- from the client so history is preserved.
drop policy if exists "sessions_select_member" on public.sessions;
create policy "sessions_select_member"
  on public.sessions for select to authenticated
  using (public.is_session_member(member_ids));

drop policy if exists "sessions_insert_member" on public.sessions;
create policy "sessions_insert_member"
  on public.sessions for insert to authenticated
  with check (host_id = auth.uid() and public.is_session_member(member_ids));

drop policy if exists "sessions_update_member" on public.sessions;
create policy "sessions_update_member"
  on public.sessions for update to authenticated
  using (public.is_session_member(member_ids))
  with check (public.is_session_member(member_ids));

-- ---------------------------------------------------------------------------
-- RPC: session_add_swipe
-- Called by both separate-device and same-device rooms. In a normal couple or
-- solo room the swipe must belong to the caller. In same-device mode one
-- member may record a swipe on behalf of the other member of the same room.
-- ---------------------------------------------------------------------------

create or replace function public.session_add_swipe(p_session_id uuid, p_swipe jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.sessions%rowtype;
  v_swipe_uid text;
  v_movie text;
  v_decision text;
  v_at bigint;
  v_swipe jsonb;
  v_remaining jsonb;
begin
  if v_uid is null then
    raise exception 'Sign in required.';
  end if;

  select * into v_session from public.sessions where id = p_session_id for update;
  if not found then
    raise exception 'Movie night not found.';
  end if;

  if not exists (
    select 1 from jsonb_array_elements_text(v_session.member_ids) m(uid) where m.uid = v_uid::text
  ) then
    raise exception 'You are not part of this movie night.';
  end if;

  v_swipe_uid := coalesce(nullif(p_swipe->>'userId', ''), v_uid::text);
  if not exists (
    select 1 from jsonb_array_elements_text(v_session.member_ids) m(uid) where m.uid = v_swipe_uid
  ) then
    raise exception 'Invalid member for this movie night.';
  end if;

  if v_swipe_uid <> v_uid::text and v_session.mode <> 'same_device' then
    raise exception 'You can only swipe for yourself in this room.';
  end if;

  v_movie := nullif(p_swipe->>'movieId', '');
  v_decision := p_swipe->>'decision';
  if v_movie is null then
    raise exception 'Missing movie.';
  end if;
  if v_decision is null or v_decision not in ('like', 'pass', 'super', 'maybe', 'watched', 'in_progress', 'never', 'save') then
    raise exception 'Invalid swipe decision.';
  end if;

  v_at := coalesce(nullif(p_swipe->>'at', '')::bigint, (extract(epoch from now()) * 1000)::bigint);
  v_swipe := p_swipe || jsonb_build_object(
    'userId', v_swipe_uid,
    'sessionId', p_session_id::text,
    'at', v_at
  );

  select coalesce(jsonb_agg(s), '[]'::jsonb) into v_remaining
  from jsonb_array_elements(coalesce(v_session.swipes, '[]'::jsonb)) s
  where not ((s->>'movieId') = v_movie and (s->>'userId') = v_swipe_uid);

  update public.sessions
  set swipes = v_remaining || jsonb_build_array(v_swipe),
      updated_at = now()
  where id = p_session_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: session_remove_swipe (undo)
-- ---------------------------------------------------------------------------

create or replace function public.session_remove_swipe(p_session_id uuid, p_user_id uuid, p_movie_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.sessions%rowtype;
  v_remaining jsonb;
begin
  if v_uid is null then
    raise exception 'Sign in required.';
  end if;

  select * into v_session from public.sessions where id = p_session_id for update;
  if not found then
    raise exception 'Movie night not found.';
  end if;

  if not exists (
    select 1 from jsonb_array_elements_text(v_session.member_ids) m(uid) where m.uid = v_uid::text
  ) then
    raise exception 'You are not part of this movie night.';
  end if;

  if p_user_id <> v_uid and v_session.mode <> 'same_device' then
    raise exception 'You can only undo your own swipe in this room.';
  end if;
  if not exists (
    select 1 from jsonb_array_elements_text(v_session.member_ids) m(uid) where m.uid = p_user_id::text
  ) then
    raise exception 'Invalid member for this movie night.';
  end if;

  select coalesce(jsonb_agg(s), '[]'::jsonb) into v_remaining
  from jsonb_array_elements(coalesce(v_session.swipes, '[]'::jsonb)) s
  where not ((s->>'movieId') = p_movie_id and (s->>'userId') = p_user_id::text);

  update public.sessions
  set swipes = v_remaining,
      undo_count = coalesce(undo_count, 0) + case
        when jsonb_array_length(v_remaining) < jsonb_array_length(coalesce(v_session.swipes, '[]'::jsonb)) then 1 else 0 end,
      updated_at = now()
  where id = p_session_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: session_sync_partner_taste
-- Same-device nights run on one signed-in account, but each partner's swipes
-- must still train that partner's own taste profile. Only members of the same
-- shared-device session can update the other member's taste this way.
-- ---------------------------------------------------------------------------

create or replace function public.session_sync_partner_taste(p_session_id uuid, p_user_id uuid, p_taste jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'Sign in required.';
  end if;

  select * into v_session from public.sessions where id = p_session_id;
  if not found then
    raise exception 'Movie night not found.';
  end if;
  if v_session.mode <> 'same_device' then
    raise exception 'Only same-device nights can update a partner taste.';
  end if;
  if p_user_id = v_uid then
    raise exception 'Update your own taste through your profile.';
  end if;
  if p_taste is null or jsonb_typeof(p_taste) <> 'object' then
    raise exception 'Invalid taste profile.';
  end if;
  if not exists (
    select 1 from jsonb_array_elements_text(v_session.member_ids) m(uid) where m.uid = v_uid::text
  ) or not exists (
    select 1 from jsonb_array_elements_text(v_session.member_ids) m(uid) where m.uid = p_user_id::text
  ) then
    raise exception 'You are not part of this movie night.';
  end if;

  update public.profiles
  set taste = p_taste, updated_at = now()
  where id = p_user_id;
  if not found then
    raise exception 'Profile not found.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: session_touch_presence
-- Presence heartbeat. Updates only the caller's lastSeenAt inside participants,
-- so it cannot replace a partner's ready, mood or confirmation change that
-- lands at the same time. The row is locked for update, as with swipe RPCs.
-- ---------------------------------------------------------------------------

create or replace function public.session_touch_presence(p_session_id uuid, p_user_id uuid, p_seen_at bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'Sign in required.';
  end if;
  if p_user_id is distinct from v_uid then
    raise exception 'You can only update your own presence.';
  end if;

  select * into v_session from public.sessions where id = p_session_id for update;
  if not found then
    raise exception 'Movie night not found.';
  end if;

  if not exists (
    select 1 from jsonb_array_elements_text(coalesce(v_session.member_ids, '[]'::jsonb)) m(uid) where m.uid = v_uid::text
  ) then
    raise exception 'You are not part of this movie night.';
  end if;

  if v_session.participants ? p_user_id::text then
    update public.sessions
    set participants = jsonb_set(
          coalesce(v_session.participants, '{}'::jsonb),
          array[p_user_id::text, 'lastSeenAt'::text],
          to_jsonb(p_seen_at),
          true
        ),
        updated_at = now()
    where id = p_session_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: join_session_by_invite
-- A signed-in user opens a two-device lobby link. If the host has no partner
-- yet, connect the caller to the host and add the caller to the lobby room in
-- one transaction. A room that already has two members stays closed.
-- ---------------------------------------------------------------------------

create or replace function public.join_session_by_invite(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.sessions%rowtype;
  v_couple public.couples%rowtype;
  v_couple_id uuid;
  v_host uuid;
  v_member_count integer;
begin
  if v_uid is null then
    raise exception 'Sign in required.';
  end if;

  select * into v_session from public.sessions where id = p_session_id for update;
  if not found then
    raise exception 'Movie night not found.';
  end if;

  if exists (
    select 1 from jsonb_array_elements_text(coalesce(v_session.member_ids, '[]'::jsonb)) m(uid)
    where m.uid = v_uid::text
  ) then
    return;
  end if;

  if v_session.mode <> 'couple' then
    raise exception 'This room cannot take a new partner.';
  end if;
  if v_session.status <> 'lobby' then
    raise exception 'This room is no longer open for a new partner.';
  end if;
  if v_session.scheduled_for is null or v_session.scheduled_for <= now() then
    if greatest(v_session.updated_at, coalesce(v_session.scheduled_for, v_session.updated_at)) < now() - interval '7 days' then
      raise exception 'This room has expired.';
    end if;
  end if;

  select count(*) into v_member_count
  from jsonb_array_elements_text(coalesce(v_session.member_ids, '[]'::jsonb));
  if v_member_count >= 2 then
    raise exception 'This room already has both partners.';
  end if;

  v_host := v_session.host_id;
  if v_uid = v_host then
    return;
  end if;

  if exists (
    select 1 from public.couples c
    where (c.member_a = v_uid and c.member_b is not null) or c.member_b = v_uid
  ) then
    raise exception 'You already have a partner connected.';
  end if;

  -- Remove the caller's own empty pending couple and its unused invites.
  delete from public.couples where member_a = v_uid and member_b is null;

  select * into v_couple from public.couples c
  where c.member_a = v_host or c.member_b = v_host
  limit 1
  for update;
  if found then
    if v_couple.member_b is not null then
      raise exception 'This room already has both partners.';
    end if;
    update public.couples set member_b = v_uid where id = v_couple.id;
    v_couple_id := v_couple.id;
  else
    insert into public.couples (member_a, member_b, created_by)
    values (v_host, v_uid, v_host)
    returning id into v_couple_id;
  end if;

  update public.sessions
  set member_ids = coalesce(v_session.member_ids, '[]'::jsonb) || jsonb_build_array(v_uid::text),
      couple_id = v_couple_id,
      participants = jsonb_set(
        coalesce(v_session.participants, '{}'::jsonb),
        array[v_uid::text],
        jsonb_build_object(
          'ready', false,
          'mood', jsonb_build_object('text', '', 'tags', jsonb_build_array()),
          'lastSeenAt', (extract(epoch from now()) * 1000)::bigint
        ),
        true
      ),
      updated_at = now()
  where id = p_session_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: delete_session
-- Host deletes a lobby or unfinished night. Confirmed nights stay in history.
-- ---------------------------------------------------------------------------

create or replace function public.delete_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'Sign in required.';
  end if;

  select * into v_session from public.sessions where id = p_session_id for update;
  if not found then
    raise exception 'Movie night not found.';
  end if;
  if v_session.host_id <> v_uid then
    raise exception 'Only the host can delete this room.';
  end if;
  if v_session.status = 'confirmed' then
    raise exception 'Completed movie nights stay in your history.';
  end if;

  delete from public.sessions where id = p_session_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: delete_my_account
-- Deletes the signed-in user's sessions, shared couple row and auth account.
-- Related profiles, invites and couples cascade through the foreign keys.
-- ---------------------------------------------------------------------------

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in required.';
  end if;

  delete from public.sessions s
  where exists (
    select 1 from jsonb_array_elements_text(coalesce(s.member_ids, '[]'::jsonb)) m(uid)
    where m.uid = v_uid::text
  );

  delete from public.couples
  where member_a = v_uid or member_b = v_uid;

  delete from auth.users where id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: join_couple_with_code
-- Redeems an invite atomically. The joining user's unused pending couple (if
-- any) is removed, the invite is marked used, and the couple receives member_b.
-- ---------------------------------------------------------------------------

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := trim(coalesce(p_endpoint, ''));
begin
  if v_uid is null then
    raise exception 'Sign in required.';
  end if;
  if v_endpoint = '' or length(trim(coalesce(p_p256dh, ''))) = 0 or length(trim(coalesce(p_auth, ''))) = 0 then
    raise exception 'Push subscription is not valid.';
  end if;

  -- One browser endpoint belongs to the user who last enabled notifications on it.
  delete from public.push_subscriptions where endpoint = v_endpoint and user_id <> v_uid;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, updated_at)
  values (v_uid, v_endpoint, trim(p_p256dh), trim(p_auth), now())
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        updated_at = now();
end;
$$;

create or replace function public.join_couple_with_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_invite public.couple_invites%rowtype;
  v_couple public.couples%rowtype;
  v_pending public.couples%rowtype;
begin
  if v_uid is null then
    raise exception 'Sign in required.';
  end if;

  select * into v_invite from public.couple_invites where code = v_code for update;
  if not found then
    raise exception 'That invite code is not valid.';
  end if;
  if v_invite.inviter_id = v_uid then
    raise exception 'That is your own invite code. Ask your partner for theirs.';
  end if;
  if v_invite.used_at is not null then
    raise exception 'This invite code has already been used.';
  end if;
  if v_invite.expires_at < now() then
    raise exception 'This invite code has expired. Ask your partner for a new one.';
  end if;

  -- If the caller is already partnered, stop.
  if exists (
    select 1 from public.couples c
    where (c.member_a = v_uid and c.member_b is not null) or c.member_b = v_uid
  ) then
    raise exception 'You already have a partner connected.';
  end if;

  -- Remove the caller's own empty pending couple (and its unused invites).
  select * into v_pending from public.couples c
  where c.member_a = v_uid and c.member_b is null
  limit 1
  for update;
  if found then
    delete from public.couples where id = v_pending.id;
  end if;

  select * into v_couple from public.couples c
  where c.id = v_invite.couple_id and c.member_a = v_invite.inviter_id and c.member_b is null
  for update;
  if not found then
    raise exception 'This invite is no longer valid. Your partner already has a connection.';
  end if;

  update public.couples set member_b = v_uid where id = v_couple.id;
  update public.couple_invites
  set used_at = now(), used_by = v_uid
  where code = v_invite.code;

  return v_couple.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
-- Anonymous keep-alive probe: RLS returns no rows for anon, but the SELECT reaches Postgres.
grant select on public.profiles to anon;
grant select, insert, update on public.couples to authenticated;
grant select, insert, update, delete on public.couple_invites to authenticated;
grant select, insert, update on public.sessions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- The send-push Edge Function uses the service role to validate events and read subscriptions.
grant select on public.profiles, public.couples, public.sessions to service_role;
grant select, delete on public.push_subscriptions to service_role;

revoke all on function public.is_session_member(jsonb) from public, anon;
revoke all on function public.is_couple_member(uuid) from public, anon;
revoke all on function public.session_add_swipe(uuid, jsonb) from public, anon;
revoke all on function public.session_remove_swipe(uuid, uuid, text) from public, anon;
revoke all on function public.session_sync_partner_taste(uuid, uuid, jsonb) from public, anon;
revoke all on function public.session_touch_presence(uuid, uuid, bigint) from public, anon;
revoke all on function public.join_session_by_invite(uuid) from public, anon;
revoke all on function public.delete_session(uuid) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
revoke all on function public.join_couple_with_code(text) from public, anon;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;

grant execute on function public.is_session_member(jsonb) to authenticated;
grant execute on function public.is_couple_member(uuid) to authenticated;
grant execute on function public.session_add_swipe(uuid, jsonb) to authenticated;
grant execute on function public.session_remove_swipe(uuid, uuid, text) to authenticated;
grant execute on function public.session_sync_partner_taste(uuid, uuid, jsonb) to authenticated;
grant execute on function public.session_touch_presence(uuid, uuid, bigint) to authenticated;
grant execute on function public.join_session_by_invite(uuid) to authenticated;
grant execute on function public.delete_session(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.join_couple_with_code(text) to authenticated;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: broadcast session changes (swipes, status, reveal, confirmations),
-- profile taste changes (personal watchlist and ratings), and couple updates
-- (shared watchlist, joint ratings and successful picks).
-- ---------------------------------------------------------------------------

alter table public.sessions replica identity full;
alter table public.profiles replica identity full;
alter table public.couples replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sessions'
    ) then
      alter publication supabase_realtime add table public.sessions;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'
    ) then
      alter publication supabase_realtime add table public.profiles;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'couples'
    ) then
      alter publication supabase_realtime add table public.couples;
    end if;
  end if;
end;
$$;
