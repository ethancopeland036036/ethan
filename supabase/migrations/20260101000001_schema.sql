-- The Podcast Game: tables, indexes and row-level security.
--
-- Access model
--   * Game tables (rooms, players, rounds, cards...) have RLS on and NO client policies. Players
--     reach them only through the functions in the next migration, which check membership and host
--     rights and never return an identity that is still secret.
--   * Owner tables (content, config, ads, reports) are readable and writable by administrators only.
--   * Helpers live in schema `private`, which the API does not expose.

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------- content
create table public.difficulties (
  id text primary key,
  label text not null,
  sort int not null
);
insert into public.difficulties values ('easy', 'Easy', 1), ('medium', 'Medium', 2), ('hard', 'Hard', 3);

create table public.categories (
  id text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  label text not null check (length(label) between 1 and 60),
  grp text not null check (length(grp) between 1 and 60),
  sort int not null default 0,
  includes text[] not null default '{}',
  active boolean not null default true
);

create or replace function private.name_key(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(lower(regexp_replace(normalize(coalesce(p, ''), NFKD), U&'[\0300-\036F]', '', 'g')), '[^[:alnum:]]+', ' ', 'g'));
$$;

create table public.identities (
  id text primary key check (id ~ '^[a-z0-9-]{1,80}$'),
  name text not null check (length(name) between 1 and 60),
  name_key text not null generated always as (private.name_key(name)) stored,
  difficulty text not null references public.difficulties (id),
  decades int[] not null default '{}',
  hint text not null default '' check (length(hint) <= 160),
  -- Only pictures you hold a licence for. The credit is required and is shown with the picture.
  image_url text check (image_url ~ '^https://'),
  image_credit text check (length(image_credit) between 1 and 160),
  active boolean not null default true,
  -- true once changed in the dashboard, so re-seeding never overwrites the owner's edits
  edited boolean not null default false,
  updated_at timestamptz not null default now(),
  check (image_url is null or image_credit is not null)
);
create unique index identities_name_key on public.identities (name_key);
create index identities_difficulty on public.identities (difficulty) where active;

create table public.identity_categories (
  identity_id text not null references public.identities (id) on delete cascade,
  category_id text not null references public.categories (id) on delete cascade,
  primary key (identity_id, category_id)
);
create index identity_categories_category on public.identity_categories (category_id);

create table public.blocked_terms (
  term text primary key check (term = lower(term) and length(term) between 2 and 60)
);

-- ---------------------------------------------------------------- owner
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

create table public.app_config (
  key text primary key check (key ~ '^[A-Za-z]{2,40}$'),
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb
);
create index audit_log_at on public.audit_log (at desc);

-- ---------------------------------------------------------------- guests and rooms
create table public.guest_sessions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'paused', 'results', 'ended')),
  version bigint not null default 1,
  host_id uuid,
  max_players int not null check (max_players between 2 and 100),
  rules jsonb not null,
  category_ids text[] not null default '{}',
  difficulties text[] not null default '{}',
  pool_size int not null default 0,
  round_number int not null default 0,
  round_id uuid,
  round_ends_at timestamptz,
  paused_at timestamptz,
  next_round_at timestamptz,
  turn_player_id uuid,
  game_over boolean not null default false,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);
create unique index rooms_live_code on public.rooms (code) where status <> 'ended';
create index rooms_activity on public.rooms (last_activity_at);

create table public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null check (length(nickname) between 1 and 20),
  status text not null default 'active' check (status in ('active', 'left', 'removed')),
  ready boolean not null default false,
  score int not null default 0,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (room_id, user_id)
);
create unique index room_players_nickname on public.room_players (room_id, lower(nickname)) where status = 'active';
create index room_players_user on public.room_players (user_id);
alter table public.rooms add constraint rooms_host_fk foreign key (host_id) references public.room_players (id) on delete set null deferrable initially deferred;

-- Cards from the host's custom decks. They exist only while the room does.
create table public.room_cards (
  room_id uuid not null references public.rooms (id) on delete cascade,
  name_key text not null,
  name text not null,
  difficulty text not null references public.difficulties (id),
  hint text not null default '',
  primary key (room_id, name_key)
);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  number int not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (room_id, number, started_at)
);
create index rounds_room on public.rounds (room_id);

-- SECRET: who each player is this round.
create table public.round_players (
  round_id uuid not null references public.rounds (id) on delete cascade,
  player_id uuid not null references public.room_players (id) on delete cascade,
  name_key text not null,
  name text not null,
  difficulty text not null,
  hints text[] not null default '{}',
  image_url text,
  image_credit text,
  status text not null default 'hidden' check (status in ('hidden', 'revealed', 'pending', 'guessed', 'out')),
  rank int,
  questions int not null default 0,
  wrong_guesses int not null default 0,
  skips int not null default 0,
  hints_used int not null default 0,
  points int not null default 0,
  deadline timestamptz,
  primary key (round_id, player_id),
  -- The guarantee that no two players in a round are the same person.
  constraint round_players_unique_identity unique (round_id, name_key)
);
create index round_players_player on public.round_players (player_id);

-- Everyone already used in this room, so rounds do not repeat them.
create table public.room_used (
  room_id uuid not null references public.rooms (id) on delete cascade,
  name_key text not null,
  primary key (room_id, name_key)
);

-- Lets a client safely resend an action after a dropped connection.
create unlogged table public.action_log (
  player_id uuid not null references public.room_players (id) on delete cascade,
  action_id uuid not null,
  at timestamptz not null default now(),
  primary key (player_id, action_id)
);

create unlogged table public.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits int not null default 1,
  primary key (bucket, window_start)
);

-- ---------------------------------------------------------------- shared decks and reports
create table public.shared_decks (
  code text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  cards jsonb not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days'
);
create index shared_decks_owner on public.shared_decks (owner_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('player', 'card', 'deck', 'ad')),
  target_id text,
  content text not null default '',
  reason text not null check (reason in ('offensive', 'harassment', 'private_info', 'sexual', 'copyright', 'misleading', 'other')),
  details text not null default '' check (length(details) <= 500),
  reporter_id uuid references auth.users (id) on delete set null,
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index reports_open on public.reports (created_at desc) where status = 'open';

-- ---------------------------------------------------------------- advertising
create table public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  sponsor text not null check (length(sponsor) between 1 and 60),
  headline text not null default '' check (length(headline) <= 90),
  kind text not null check (kind in ('image', 'video')),
  media_url text not null check (media_url ~ '^https?://'),
  click_url text check (click_url is null or click_url ~ '^https://'),
  seconds int not null default 5 check (seconds between 1 and 30),
  weight int not null default 1 check (weight between 0 and 100),
  placements text[] not null check (placements <@ array['lobby_break', 'game_over', 'rewarded'] and cardinality(placements) > 0),
  status text not null default 'draft' check (status in ('draft', 'live', 'paused', 'removed')),
  -- The owner confirms rights and a rating suitable for a general audience before it can run.
  approved boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at),
  check (status <> 'live' or approved)
);
create index ad_campaigns_live on public.ad_campaigns (starts_at, ends_at) where status = 'live';

-- Aggregates only: no device, player or IP is stored with an ad event.
create table public.ad_stats_daily (
  campaign_id uuid not null references public.ad_campaigns (id) on delete cascade,
  day date not null,
  placement text not null,
  impressions int not null default 0,
  completes int not null default 0,
  clicks int not null default 0,
  primary key (campaign_id, day, placement)
);
create unlogged table public.ad_event_ids (
  id uuid not null,
  kind text not null,
  at timestamptz not null default now(),
  primary key (id, kind)
);

-- ---------------------------------------------------------------- row-level security
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
-- Tables added later must be opened deliberately too.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;
-- The built-in EXECUTE grant to PUBLIC is a global default; the schema-level lines cannot remove it.
alter default privileges revoke execute on functions from public;

-- Administrators: a permanent account listed in `admins`. If the account has two-step
-- verification set up, the session must have passed it.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()))
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
    and (
      coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified')
    );
$$;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['categories', 'difficulties', 'identities', 'identity_categories', 'blocked_terms', 'app_config', 'ad_campaigns', 'reports', 'shared_decks'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_all on public.%I for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
  end loop;
  foreach t in array array['ad_stats_daily', 'audit_log', 'admins'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- owner triggers
create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(coalesce(new, old));
begin
  -- Seeding and maintenance run without a signed-in user and are not logged.
  if auth.uid() is not null then
    insert into public.audit_log (admin_id, action, entity, entity_id, detail)
    values (auth.uid(), lower(tg_op), tg_table_name, coalesce(r ->> 'id', r ->> 'key', r ->> 'code', r ->> 'term'), r - 'cards');
  end if;
  return coalesce(new, old);
end $$;
do $$
declare t text;
begin
  foreach t in array array['categories', 'identities', 'blocked_terms', 'app_config', 'ad_campaigns', 'reports', 'shared_decks'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;

create or replace function private.touch_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if auth.uid() is not null then new.edited := true; end if;
  return new;
end $$;
create trigger touch before insert or update on public.identities for each row execute function private.touch_identity();

-- Phones refresh their offline copy of the identity list when this number changes.
create sequence private.identity_version start 2;
create or replace function private.bump_identities() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform nextval('private.identity_version');
  return null;
end $$;
create trigger bump after insert or update or delete on public.identities for each statement execute function private.bump_identities();
create trigger bump after insert or update or delete on public.identity_categories for each statement execute function private.bump_identities();
create trigger bump after insert or update or delete on public.categories for each statement execute function private.bump_identities();

-- ---------------------------------------------------------------- sponsor creative storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sponsor', 'sponsor', true, 52428800, array['image/png', 'image/jpeg', 'image/webp', 'video/mp4'])
on conflict (id) do nothing;
create policy sponsor_admin on storage.objects for all to authenticated
  using (bucket_id = 'sponsor' and (select private.is_admin()))
  with check (bucket_id = 'sponsor' and (select private.is_admin()));
