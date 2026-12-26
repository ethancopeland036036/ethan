-- The Podcast Game: server-side game logic. Every function that changes a room
--   1. applies a rate limit, 2. locks the room row, 3. checks membership (and host rights),
--   4. applies any timer or host change that is due, 5. acts, 6. tells phones to refresh.
-- The lock order is always rate limit -> room -> everything else, so calls cannot deadlock.

-- ---------------------------------------------------------------- small helpers
create or replace function private.fail(p_code text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using message = p_code, errcode = 'P0001';
end $$;

create or replace function private.uid() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('NOT_SIGNED_IN'); end if;
  return auth.uid();
end $$;

-- A short-lived hash of the caller's network address, used only for rate limits.
create or replace function private.ip_key() returns text
language sql stable set search_path = '' as $$
  with h as (select nullif(current_setting('request.headers', true), '')::jsonb as j)
  select md5(coalesce(j ->> 'cf-connecting-ip', split_part(j ->> 'x-forwarded-for', ',', 1), 'none') || current_date::text) from h;
$$;

create or replace function private.rate_limit(p_bucket text, p_max int, p_seconds int) returns void
language plpgsql security definer set search_path = '' as $$
declare v int; w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds);
begin
  insert into public.rate_limits as r (bucket, window_start) values (p_bucket, w)
  on conflict (bucket, window_start) do update set hits = r.hits + 1 returning hits into v;
  if v > p_max then perform private.fail('RATE_LIMITED'); end if;
end $$;

create or replace function private.new_code(p_len int) returns text
language plpgsql volatile set search_path = '' as $$
declare
  a constant text := '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  b bytea;
  c text := '';
begin
  while length(c) < p_len loop
    b := uuid_send(gen_random_uuid());
    for i in 0..5 loop -- bytes 6 and 8 carry fixed version bits
      if get_byte(b, i) < 240 and length(c) < p_len then c := c || substr(a, get_byte(b, i) % 30 + 1, 1); end if;
    end loop;
  end loop;
  return c;
end $$;

create or replace function private.clean_text(p text, p_max int) returns text
language sql immutable set search_path = '' as $$
  select btrim(left(btrim(regexp_replace(regexp_replace(coalesce(p, ''), U&'[\0001-\001F\007F-\009F\200B\200E\200F\2028-\202E\2060-\206F\FEFF]', ' ', 'g'), '\s+', ' ', 'g')), p_max));
$$;

-- Whole-word match, after undoing common letter swaps, so "Dick Van Dyke" is never caught by accident.
create or replace function private.check_text(p text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare plain text := ' ' || private.name_key(p) || ' ';
        swapped text := ' ' || private.name_key(translate(lower(p), '013457$@!', 'oieastsai')) || ' ';
begin
  if exists (select 1 from public.blocked_terms b where plain like '% ' || b.term || ' %' or swapped like '% ' || b.term || ' %') then
    perform private.fail('TEXT_NOT_ALLOWED');
  end if;
end $$;

-- ---------------------------------------------------------------- rules (mirrors packages/core/src/rules.ts)
create table private.rule_defs (
  key text primary key,
  type text not null check (type in ('number', 'bool', 'enum')),
  dflt jsonb not null,
  min int,
  max int,
  options text[]
);
insert into private.rule_defs values
  ('roundSeconds', 'number', '0', 0, 3600, null),
  ('playerSeconds', 'number', '0', 0, 1800, null),
  ('questionStyle', 'enum', '"open"', null, null, array['open', 'yesno']),
  ('questionLimit', 'number', '0', 0, 100, null),
  ('guessLimit', 'number', '0', 0, 20, null),
  ('hints', 'bool', 'true', null, null, null),
  ('turnRotation', 'bool', 'false', null, null, null),
  ('rounds', 'number', '0', 0, 50, null),
  ('roundEnds', 'enum', '"everyone"', null, null, array['everyone', 'first']),
  ('autoAdvance', 'bool', 'false', null, null, null),
  ('scoring', 'bool', 'false', null, null, null),
  ('confirmGuesses', 'enum', '"self"', null, null, array['self', 'host']),
  ('pointsCorrect', 'number', '10', 0, 100, null),
  ('bonusFirst', 'number', '5', 0, 100, null),
  ('penaltyWrong', 'number', '0', 0, 100, null),
  ('penaltySkip', 'number', '0', 0, 100, null),
  ('targetScore', 'number', '0', 0, 1000, null),
  ('allowSkip', 'bool', 'true', null, null, null),
  ('allowRepeats', 'bool', 'false', null, null, null),
  ('allowLateJoin', 'bool', 'true', null, null, null);

create or replace function private.sanitize_rules(p jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_object_agg(d.key, case
    when d.type = 'bool' and jsonb_typeof(p -> d.key) = 'boolean' then p -> d.key
    when d.type = 'enum' and (p ->> d.key) = any (d.options) then p -> d.key
    when d.type = 'number' and jsonb_typeof(p -> d.key) = 'number'
      and (p ->> d.key)::numeric between d.min and d.max and (p ->> d.key)::numeric % 1 = 0
      then to_jsonb((p ->> d.key)::numeric::int)
    else d.dflt end)
  from private.rule_defs d;
$$;

create or replace function private.config(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.app_config where key = p_key;
$$;

-- ---------------------------------------------------------------- identity pool
create or replace function private.expand_categories(p text[]) returns text[]
language sql stable security definer set search_path = '' as $$
  with recursive t(id) as (
    select c.id from public.categories c where c.id = any (p) and c.active
    union
    select c.id from t join public.categories a on a.id = t.id
      join public.categories c on c.id = any (a.includes) and c.active
  ) select coalesce(array_agg(id), '{}') from t;
$$;

create or replace function private.pool(p_room public.rooms)
returns table (name_key text, name text, difficulty text, hints text[], image_url text, image_credit text)
language sql stable security definer set search_path = '' as $$
  with cats as (select private.expand_categories(p_room.category_ids) as ids),
  cards as (
    select c.name_key, c.name, c.difficulty, case when c.hint = '' then array['From a custom deck'] else array['From a custom deck', c.hint] end as hints, null::text as image_url, null::text as image_credit
    from public.room_cards c where c.room_id = p_room.id
  ),
  builtin as (
    select i.name_key, i.name, i.difficulty,
      array_remove(array[
        (select string_agg(c.label, ', ' order by c.sort) from public.identity_categories ic join public.categories c on c.id = ic.category_id where ic.identity_id = i.id),
        nullif(i.hint, '')], null) as hints, i.image_url, i.image_credit
    from public.identities i, cats
    where i.active
      and (exists (select 1 from public.identity_categories ic where ic.identity_id = i.id and ic.category_id = any (cats.ids))
        or exists (select 1 from unnest(i.decades) d where 'd' || d = any (cats.ids)))
      and not exists (select 1 from cards k where k.name_key = i.name_key)
  )
  select x.* from (select * from cards union all select * from builtin) x
  where cardinality(p_room.difficulties) = 0 or x.difficulty = any (p_room.difficulties);
$$;

-- Gives each listed player someone nobody else in this round has. False when there are not enough.
create or replace function private.deal(p_room public.rooms, p_round uuid, p_players uuid[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_n int; v_repeats boolean := (p_room.rules ->> 'allowRepeats')::boolean;
begin
  with fresh as (
    select p.* from private.pool(p_room) p
    where not exists (select 1 from public.round_players r where r.round_id = p_round and r.name_key = p.name_key)
      and (v_repeats or not exists (select 1 from public.room_used u where u.room_id = p_room.id and u.name_key = p.name_key))
    order by gen_random_uuid() limit cardinality(p_players)
  ), numbered as (select f.*, row_number() over () as n from fresh f),
  who as (select id, row_number() over (order by gen_random_uuid()) as n from unnest(p_players) id),
  put as (
    insert into public.round_players (round_id, player_id, name_key, name, difficulty, hints, image_url, image_credit)
    select p_round, w.id, f.name_key, f.name, f.difficulty, f.hints, f.image_url, f.image_credit from who w join numbered f using (n)
    where (select count(*) from numbered) = cardinality(p_players)
    on conflict (round_id, player_id) do update
      set name_key = excluded.name_key, name = excluded.name, difficulty = excluded.difficulty, hints = excluded.hints, image_url = excluded.image_url, image_credit = excluded.image_credit,
          status = 'hidden', hints_used = 0, skips = public.round_players.skips + 1
    returning name_key
  ), used as (
    insert into public.room_used (room_id, name_key) select p_room.id, name_key from put on conflict do nothing
  )
  select count(*) into v_n from put;
  return v_n = cardinality(p_players);
end $$;

-- ---------------------------------------------------------------- room state
create or replace function private.bump(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  update public.rooms set version = version + 1, last_activity_at = now() where id = p_room returning version into v;
  -- The message carries only a number. Each phone then asks for the state it is allowed to see.
  perform realtime.send(jsonb_build_object('v', v), 'changed', 'room:' || p_room, true);
end $$;

-- Must match turnPoints() in packages/core/src/scoring.ts.
create or replace function private.turn_points(p_rules jsonb, p public.round_players) returns int
language sql immutable set search_path = '' as $$
  select case when not (p_rules ->> 'scoring')::boolean then 0 else
    case when p.status = 'guessed' then (p_rules ->> 'pointsCorrect')::int + case when p.rank = 1 then (p_rules ->> 'bonusFirst')::int else 0 end else 0 end
    - p.wrong_guesses * (p_rules ->> 'penaltyWrong')::int - p.skips * (p_rules ->> 'penaltySkip')::int end;
$$;

create or replace function private.rescore(p_rules jsonb, p_round uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.round_players; v int;
begin
  select * into r from public.round_players where round_id = p_round and player_id = p_player;
  v := private.turn_points(p_rules, r);
  if v <> r.points then
    update public.round_players set points = v where round_id = p_round and player_id = p_player;
    update public.room_players set score = score + v - r.points where id = p_player;
  end if;
end $$;

-- The next player still guessing, in joining order after the given one.
create or replace function private.next_turn(p_room public.rooms, p_after uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.room_players p
  join public.round_players r on r.player_id = p.id and r.round_id = p_room.round_id
  where p.room_id = p_room.id and p.status = 'active' and r.status in ('hidden', 'revealed', 'pending')
    and p.last_seen_at > now() - interval '60 seconds'
  order by exists (select 1 from public.room_players a where a.id = p_after and (p.joined_at, p.id) > (a.joined_at, a.id)) desc, p.joined_at, p.id
  limit 1;
$$;

create or replace function private.finish_round(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_over boolean;
begin
  select * into r from public.rooms where id = p_room;
  update public.round_players set status = 'out' where round_id = r.round_id and status in ('hidden', 'revealed', 'pending');
  update public.rounds set ended_at = now() where id = r.round_id;
  v_over := ((r.rules ->> 'rounds')::int > 0 and r.round_number >= (r.rules ->> 'rounds')::int)
    or ((r.rules ->> 'scoring')::boolean and (r.rules ->> 'targetScore')::int > 0
        and exists (select 1 from public.room_players p where p.room_id = p_room and p.status = 'active' and p.score >= (r.rules ->> 'targetScore')::int));
  update public.rooms set status = 'results', game_over = v_over, round_ends_at = null, paused_at = null, turn_player_id = null,
    next_round_at = case when (r.rules ->> 'autoAdvance')::boolean and not v_over then now() + interval '15 seconds' end
  where id = p_room;
  update public.room_players set ready = false where room_id = p_room and ready;
end $$;

-- Ends the round once nobody is left guessing. Someone who has been offline for 90 seconds does
-- not hold everyone else up.
create or replace function private.check_round(p_room uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_open int; v_guessed int; v_all int;
begin
  select * into r from public.rooms where id = p_room;
  if r.status not in ('playing', 'paused') then return false; end if;
  select count(*) filter (where x.status in ('hidden', 'revealed', 'pending') and p.last_seen_at > now() - interval '90 seconds'),
         count(*) filter (where x.status = 'guessed'), count(*)
    into v_open, v_guessed, v_all
  from public.round_players x join public.room_players p on p.id = x.player_id and p.status = 'active' where x.round_id = r.round_id;
  if (v_open = 0 and v_all > 0) or v_all = 0 or (r.rules ->> 'roundEnds' = 'first' and v_guessed > 0) then
    perform private.finish_round(p_room);
    return true;
  end if;
  return false;
end $$;

create or replace function private.begin_round(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_players uuid[]; v_round uuid; v_seconds int;
begin
  select * into r from public.rooms where id = p_room;
  select array_agg(id) into v_players from public.room_players
    where room_id = p_room and status = 'active' and last_seen_at > now() - interval '90 seconds';
  if coalesce(cardinality(v_players), 0) < 2 then perform private.fail('NEED_PLAYERS'); end if;
  insert into public.rounds (room_id, number) values (p_room, r.round_number + 1) returning id into v_round;
  if not private.deal(r, v_round, v_players) then perform private.fail('POOL_TOO_SMALL'); end if;
  v_seconds := (r.rules ->> 'roundSeconds')::int;
  update public.rooms set status = 'playing', round_id = v_round, round_number = round_number + 1, next_round_at = null, paused_at = null,
    -- Ten seconds of grace covers the reveal countdown.
    round_ends_at = case when v_seconds > 0 then now() + make_interval(secs => v_seconds + 10) end
  where id = p_room returning * into r;
  update public.room_players set ready = false where room_id = p_room and ready;
  if (r.rules ->> 'turnRotation')::boolean then
    update public.rooms set turn_player_id = private.next_turn(r, r.host_id) where id = p_room;
  end if;
end $$;

-- Applies whatever is due: expired timers, a host who has gone, the automatic next round.
-- Runs whenever any phone talks to the room, so no background job is needed. Caller holds the lock.
create or replace function private.settle(p_room uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_changed boolean := false; v_new uuid;
begin
  select * into r from public.rooms where id = p_room;
  if r.status = 'ended' then return false; end if;

  if not exists (select 1 from public.room_players p where p.id = r.host_id and p.status = 'active' and p.last_seen_at > now() - interval '45 seconds') then
    select p.id into v_new from public.room_players p
      where p.room_id = p_room and p.status = 'active' and p.last_seen_at > now() - interval '45 seconds' order by p.joined_at limit 1;
    if v_new is not null and v_new is distinct from r.host_id then
      update public.rooms set host_id = v_new where id = p_room;
      v_changed := true;
    end if;
  end if;

  if r.status = 'playing' then
    update public.round_players set status = 'out' where round_id = r.round_id and status in ('hidden', 'revealed') and deadline < now();
    v_changed := v_changed or found;
    if r.round_ends_at < now() then
      perform private.finish_round(p_room);
      v_changed := true;
    elsif private.check_round(p_room) then
      v_changed := true;
    elsif (r.rules ->> 'turnRotation')::boolean and not exists (
      select 1 from public.room_players p join public.round_players x on x.player_id = p.id and x.round_id = r.round_id
      where p.id = r.turn_player_id and p.status = 'active' and p.last_seen_at > now() - interval '60 seconds' and x.status in ('hidden', 'revealed', 'pending')
    ) then
      v_new := private.next_turn(r, r.turn_player_id);
      if v_new is distinct from r.turn_player_id then
        update public.rooms set turn_player_id = v_new where id = p_room;
        v_changed := true;
      end if;
    end if;
  elsif r.status = 'results' and r.next_round_at < now() then
    begin
      perform private.begin_round(p_room);
    exception when raise_exception then
      update public.rooms set next_round_at = null where id = p_room; -- too few players or people: wait for the host
    end;
    v_changed := true;
  end if;
  return v_changed;
end $$;

create or replace function private.state(p_room uuid, p_me uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'code', r.code, 'status', r.status, 'version', r.version, 'serverNow', now(), 'maxPlayers', r.max_players,
    'rules', r.rules, 'categoryIds', r.category_ids, 'difficulties', r.difficulties,
    'customCards', (select count(*) from public.room_cards c where c.room_id = r.id), 'poolSize', r.pool_size,
    'roundNumber', r.round_number, 'roundId', r.round_id,
    'roundEndsAt', case when r.paused_at is null then r.round_ends_at end, 'nextRoundAt', r.next_round_at,
    'turnPlayerId', r.turn_player_id, 'gameOver', r.game_over, 'me', p_me,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nickname', p.nickname, 'isHost', p.id = r.host_id, 'isMe', p.id = p_me,
        'online', p.last_seen_at > now() - interval '40 seconds', 'ready', p.ready, 'score', p.score,
        'round', case when r.status in ('lobby', 'ended') then null when x.player_id is null then
            jsonb_build_object('status', 'waiting', 'rank', null, 'questions', 0, 'wrongGuesses', 0, 'skips', 0, 'hintsUsed', 0, 'points', 0, 'identity', null, 'deadline', null)
          else jsonb_build_object(
            'status', x.status, 'rank', x.rank, 'questions', x.questions, 'wrongGuesses', x.wrong_guesses, 'skips', x.skips, 'hintsUsed', x.hints_used, 'points', x.points,
            -- The only place another player's identity can appear, and only once it is no longer secret.
            'identity', case when x.status = 'guessed' or r.status = 'results' then x.name end,
            'deadline', case when r.paused_at is null then x.deadline end) end
      ) order by p.joined_at, p.id)
      from public.room_players p left join public.round_players x on x.player_id = p.id and x.round_id = r.round_id
      where p.room_id = r.id and p.status = 'active'), '[]'::jsonb))
  from public.rooms r where r.id = p_room;
$$;

-- Common entry for every room action. Returns the caller's player row.
create or replace function private.enter(p_room uuid, p_host boolean default false, p_bucket text default 'act', p_max int default 90) returns public.room_players
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.uid(); r public.rooms; me public.room_players;
begin
  perform private.rate_limit(p_bucket || ':' || v_uid, p_max, 60);
  select * into r from public.rooms where id = p_room for update;
  if r.id is null then perform private.fail('ROOM_NOT_FOUND'); end if;
  select * into me from public.room_players where room_id = p_room and user_id = v_uid;
  if me.status = 'removed' then perform private.fail('REMOVED'); end if;
  if me.id is null then perform private.fail('ROOM_NOT_FOUND'); end if; -- do not confirm that a room exists
  if me.status <> 'active' then perform private.fail('NOT_IN_ROOM'); end if;
  if r.status = 'ended' then perform private.fail('ROOM_ENDED'); end if;
  update public.room_players set last_seen_at = now() where id = me.id;
  if private.settle(p_room) then perform private.bump(p_room); end if;
  if p_host and not exists (select 1 from public.rooms where id = p_room and host_id = me.id) then perform private.fail('NOT_HOST'); end if;
  return me;
end $$;

create or replace function private.done(p_room uuid, p_me uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_round(p_room);
  perform private.bump(p_room);
  return private.state(p_room, p_me);
end $$;

-- True the first time an action id is seen for this player.
create or replace function private.once(p_player uuid, p_action uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.action_log (player_id, action_id) values (p_player, p_action) on conflict do nothing;
  return found;
end $$;

-- ---------------------------------------------------------------- content set-up
create or replace function private.apply_content(p_room uuid, p_categories text[], p_difficulties text[], p_cards jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_bad text;
begin
  if p_cards is not null then
    if jsonb_typeof(p_cards) <> 'array' or jsonb_array_length(p_cards) > 2000 then perform private.fail('DECK_INVALID'); end if;
    delete from public.room_cards where room_id = p_room;
    insert into public.room_cards (room_id, name_key, name, difficulty, hint)
    select distinct on (private.name_key(n)) p_room, private.name_key(n), n,
      case when c ->> 'difficulty' in ('easy', 'medium', 'hard') then c ->> 'difficulty' else 'medium' end, private.clean_text(c ->> 'hint', 120)
    from jsonb_array_elements(p_cards) c, lateral (select private.clean_text(c ->> 'name', 60) as n) t
    where private.name_key(n) <> '';
    -- One word-boundary search over all cards at once; checking 2,000 cards singly would be slow.
    select k.name into v_bad from public.room_cards k join public.blocked_terms b
      on ' ' || k.name_key || ' ' || private.name_key(k.hint) || ' ' like '% ' || b.term || ' %' where k.room_id = p_room limit 1;
    if v_bad is not null then perform private.fail('TEXT_NOT_ALLOWED'); end if;
  end if;
  update public.rooms set
    category_ids = (select coalesce(array_agg(c.id order by c.sort), '{}') from public.categories c where c.id = any (p_categories) and c.active),
    difficulties = (select coalesce(array_agg(d.id order by d.sort), '{}') from public.difficulties d where d.id = any (p_difficulties))
  where id = p_room returning * into r;
  if cardinality(r.category_ids) = 0 and not exists (select 1 from public.room_cards where room_id = p_room) then perform private.fail('NO_CONTENT'); end if;
  update public.rooms set pool_size = (select count(*) from private.pool(r)) where id = p_room;
end $$;

create or replace function private.valid_nickname(p text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text := private.clean_text(p, 20);
begin
  if private.name_key(v) = '' then perform private.fail('NICKNAME_INVALID'); end if;
  perform private.check_text(v);
  return v;
end $$;

create or replace function private.seen_guest(p_uid uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.guest_sessions (user_id) values (p_uid) on conflict (user_id) do update set last_seen_at = now();
$$;

-- ---------------------------------------------------------------- PUBLIC API: rooms
create or replace function public.create_room(p_nickname text, p_rules jsonb, p_categories text[], p_difficulties text[], p_cards jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.uid(); v_room uuid; v_me uuid; v_nick text; v_code text; v_max int;
begin
  perform private.rate_limit('create:' || v_uid, 6, 60);
  perform private.rate_limit('create-ip:' || private.ip_key(), 300, 3600);
  if coalesce((private.config('features') ->> 'multiplayer')::boolean, true) is false then perform private.fail('MULTIPLAYER_OFF'); end if;
  v_nick := private.valid_nickname(p_nickname);
  perform private.seen_guest(v_uid);
  v_max := least(greatest(coalesce((private.config('maxPlayers') #>> '{}')::int, 20), 2), 100);
  for i in 1..20 loop
    v_code := private.new_code(6);
    insert into public.rooms (code, max_players, rules) values (v_code, v_max, private.sanitize_rules(p_rules))
      on conflict (code) where status <> 'ended' do nothing returning id into v_room;
    exit when v_room is not null;
  end loop;
  insert into public.room_players (room_id, user_id, nickname) values (v_room, v_uid, v_nick) returning id into v_me;
  update public.rooms set host_id = v_me where id = v_room;
  perform private.apply_content(v_room, p_categories, p_difficulties, p_cards);
  return private.state(v_room, v_me);
end $$;

-- Failures come back as {error} instead of an exception so failed attempts still count towards the
-- rate limit; an exception would roll the count back and allow codes to be guessed.
create or replace function public.join_room(p_code text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.uid(); r public.rooms; me public.room_players; v_nick text;
begin
  perform private.rate_limit('join:' || v_uid, 15, 60);
  perform private.rate_limit('join-ip:' || private.ip_key(), 120, 60);
  select * into r from public.rooms where code = regexp_replace(upper(coalesce(p_code, '')), '[^0-9A-Z]', '', 'g') and status <> 'ended' for update;
  if r.id is null then return jsonb_build_object('error', 'ROOM_NOT_FOUND'); end if;
  select * into me from public.room_players where room_id = r.id and user_id = v_uid;
  if me.status = 'removed' then return jsonb_build_object('error', 'REMOVED'); end if;
  v_nick := private.valid_nickname(p_nickname);
  if exists (select 1 from public.room_players where room_id = r.id and status = 'active' and lower(nickname) = lower(v_nick) and user_id <> v_uid) then
    return jsonb_build_object('error', 'NICKNAME_TAKEN');
  end if;
  if me.status is distinct from 'active' then
    if (select count(*) from public.room_players where room_id = r.id and status = 'active') >= r.max_players then return jsonb_build_object('error', 'ROOM_FULL'); end if;
    if r.status in ('playing', 'paused') and not (r.rules ->> 'allowLateJoin')::boolean then return jsonb_build_object('error', 'LATE_JOIN_OFF'); end if;
  end if;
  perform private.seen_guest(v_uid);
  insert into public.room_players (room_id, user_id, nickname) values (r.id, v_uid, v_nick)
    on conflict (room_id, user_id) do update set nickname = excluded.nickname, status = 'active', last_seen_at = now()
    returning * into me;
  perform private.settle(r.id);
  select * into r from public.rooms where id = r.id;
  if r.status in ('playing', 'paused') and not exists (select 1 from public.round_players where round_id = r.round_id and player_id = me.id) then
    perform private.deal(r, r.round_id, array[me.id]); -- if nobody is left to deal, they wait for the next round
  end if;
  perform private.bump(r.id);
  return private.state(r.id, me.id);
end $$;

-- Heartbeat and refresh in one. Phones call it on every "changed" message and every 15 seconds.
create or replace function public.get_room_state(p_room uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, false, 'state', 240);
begin
  return private.state(p_room, me.id);
end $$;

create or replace function public.update_room(p_room uuid, p_rules jsonb, p_categories text[], p_difficulties text[], p_cards jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, true);
begin
  if (select status from public.rooms where id = p_room) not in ('lobby', 'results') then perform private.fail('ROUND_ACTIVE'); end if;
  update public.rooms set rules = private.sanitize_rules(p_rules) where id = p_room;
  perform private.apply_content(p_room, p_categories, p_difficulties, p_cards);
  return private.done(p_room, me.id);
end $$;

create or replace function public.set_ready(p_room uuid, p_ready boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room);
begin
  update public.room_players set ready = coalesce(p_ready, false) where id = me.id;
  return private.done(p_room, me.id);
end $$;

-- p_round is the round number the host's phone was showing, so a double tap cannot start two.
create or replace function public.start_round(p_room uuid, p_round int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, true); r public.rooms;
begin
  select * into r from public.rooms where id = p_room;
  if r.round_number <> p_round or r.status in ('playing', 'paused') then return private.state(p_room, me.id); end if;
  if r.game_over then
    update public.room_players set score = 0 where room_id = p_room;
    update public.rooms set round_number = 0, game_over = false where id = p_room;
  end if;
  perform private.begin_round(p_room);
  return private.done(p_room, me.id);
end $$;

create or replace function public.end_round(p_room uuid, p_round_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, true);
begin
  if exists (select 1 from public.rooms where id = p_room and round_id = p_round_id and status in ('playing', 'paused')) then
    perform private.finish_round(p_room);
  end if;
  return private.done(p_room, me.id);
end $$;

create or replace function public.pause_round(p_room uuid, p_paused boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, true); r public.rooms;
begin
  select * into r from public.rooms where id = p_room;
  if p_paused and r.status = 'playing' then
    update public.rooms set status = 'paused', paused_at = now() where id = p_room;
  elsif not p_paused and r.status = 'paused' then
    update public.round_players set deadline = deadline + (now() - r.paused_at) where round_id = r.round_id and deadline is not null;
    update public.rooms set status = 'playing', paused_at = null, round_ends_at = round_ends_at + (now() - r.paused_at) where id = p_room;
  end if;
  return private.done(p_room, me.id);
end $$;

create or replace function public.reset_scores(p_room uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, true); r public.rooms;
begin
  select * into r from public.rooms where id = p_room;
  if r.status in ('playing', 'paused') then perform private.fail('ROUND_ACTIVE'); end if;
  update public.room_players set score = 0 where room_id = p_room;
  update public.rooms set round_number = 0, game_over = false, status = 'lobby', round_id = null, next_round_at = null where id = p_room;
  return private.done(p_room, me.id);
end $$;

create or replace function private.drop_from_round(p_room uuid, p_player uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.round_players where player_id = p_player and status <> 'guessed'
    and round_id = (select round_id from public.rooms where id = p_room and status in ('playing', 'paused'));
$$;

create or replace function public.remove_player(p_room uuid, p_player uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, true);
begin
  if p_player = me.id then perform private.fail('TARGET_NOT_IN_ROOM'); end if;
  update public.room_players set status = 'removed' where id = p_player and room_id = p_room;
  if not found then perform private.fail('TARGET_NOT_IN_ROOM'); end if;
  perform private.drop_from_round(p_room, p_player);
  perform private.settle(p_room);
  return private.done(p_room, me.id);
end $$;

create or replace function public.transfer_host(p_room uuid, p_player uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, true);
begin
  if not exists (select 1 from public.room_players where id = p_player and room_id = p_room and status = 'active') then perform private.fail('TARGET_NOT_IN_ROOM'); end if;
  update public.rooms set host_id = p_player where id = p_room;
  return private.done(p_room, me.id);
end $$;

create or replace function public.leave_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.uid(); v_me uuid; v_next uuid;
begin
  perform 1 from public.rooms where id = p_room and status <> 'ended' for update;
  if not found then return; end if;
  update public.room_players set status = 'left', ready = false where room_id = p_room and user_id = v_uid and status = 'active' returning id into v_me;
  if v_me is null then return; end if;
  perform private.drop_from_round(p_room, v_me);
  -- Hand over at once: someone who left on purpose is not coming back in 45 seconds.
  select id into v_next from public.room_players where room_id = p_room and status = 'active' order by last_seen_at > now() - interval '45 seconds' desc, joined_at limit 1;
  if v_next is null then
    update public.rooms set status = 'ended' where id = p_room;
  else
    update public.rooms set host_id = v_next where id = p_room and host_id = v_me;
    perform private.settle(p_room);
    perform private.check_round(p_room);
  end if;
  perform private.bump(p_room);
end $$;

create or replace function public.end_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, true);
begin
  update public.rooms set status = 'ended' where id = p_room;
  delete from public.room_cards where room_id = p_room;
  perform private.bump(p_room);
end $$;

-- ---------------------------------------------------------------- PUBLIC API: playing
-- Loads the caller's row for the round they are looking at.
create or replace function private.my_turn(p_room uuid, p_round_id uuid, p_me uuid) returns public.round_players
language plpgsql stable security definer set search_path = '' as $$
declare x public.round_players;
begin
  if not exists (select 1 from public.rooms where id = p_room and round_id = p_round_id and status in ('playing', 'paused')) then perform private.fail('ROUND_OVER'); end if;
  select * into x from public.round_players where round_id = p_round_id and player_id = p_me;
  if x.player_id is null then perform private.fail('STALE'); end if;
  return x;
end $$;

-- The one function that returns a secret identity, and only the caller's own.
create or replace function public.reveal_identity(p_room uuid, p_round_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room); x public.round_players; v_sec int;
begin
  x := private.my_turn(p_room, p_round_id, me.id);
  if x.status = 'hidden' then
    select (rules ->> 'playerSeconds')::int into v_sec from public.rooms where id = p_room;
    update public.round_players set status = 'revealed',
      deadline = case when v_sec > 0 then coalesce(deadline, now() + make_interval(secs => v_sec + 5)) end
    where round_id = p_round_id and player_id = me.id;
    perform private.bump(p_room);
  end if;
  return jsonb_build_object('name', x.name, 'skips', x.skips, 'difficulty', x.difficulty, 'imageUrl', x.image_url, 'imageCredit', x.image_credit);
end $$;

-- p_skips is how many skips the phone knew about: a resend cannot skip twice.
create or replace function public.skip_identity(p_room uuid, p_round_id uuid, p_skips int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room); x public.round_players; r public.rooms;
begin
  x := private.my_turn(p_room, p_round_id, me.id);
  select * into r from public.rooms where id = p_room;
  if not (r.rules ->> 'allowSkip')::boolean then perform private.fail('SKIP_OFF'); end if;
  if x.skips = p_skips and x.status in ('hidden', 'revealed') then
    if not private.deal(r, p_round_id, array[me.id]) then perform private.fail('POOL_TOO_SMALL'); end if;
    perform private.rescore(r.rules, p_round_id, me.id);
  end if;
  return private.done(p_room, me.id);
end $$;

create or replace function private.mark_correct(p_room uuid, p_round uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.round_players set status = 'guessed', deadline = null,
    rank = (select count(*) + 1 from public.round_players where round_id = p_round and status = 'guessed')
  where round_id = p_round and player_id = p_player;
  perform private.rescore((select rules from public.rooms where id = p_room), p_round, p_player);
end $$;

create or replace function public.submit_guess(p_room uuid, p_round_id uuid, p_correct boolean, p_action uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room); x public.round_players; r public.rooms;
begin
  x := private.my_turn(p_room, p_round_id, me.id);
  select * into r from public.rooms where id = p_room;
  if x.status = 'out' then perform private.fail('TIME_UP'); end if;
  -- Nobody can guess before they have shown the room who they are.
  if x.status = 'revealed' and private.once(me.id, p_action) then
    if p_correct then
      if r.rules ->> 'confirmGuesses' = 'host' and r.host_id <> me.id then
        update public.round_players set status = 'pending' where round_id = p_round_id and player_id = me.id;
      else
        perform private.mark_correct(p_room, p_round_id, me.id);
      end if;
    else
      update public.round_players set wrong_guesses = wrong_guesses + 1,
        status = case when (r.rules ->> 'guessLimit')::int > 0 and wrong_guesses + 1 >= (r.rules ->> 'guessLimit')::int then 'out' else status end
      where round_id = p_round_id and player_id = me.id;
      perform private.rescore(r.rules, p_round_id, me.id);
    end if;
  end if;
  return private.done(p_room, me.id);
end $$;

create or replace function public.confirm_guess(p_room uuid, p_round_id uuid, p_player uuid, p_ok boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room, true); r public.rooms;
begin
  select * into r from public.rooms where id = p_room;
  if r.round_id is distinct from p_round_id then perform private.fail('ROUND_OVER'); end if;
  if exists (select 1 from public.round_players x join public.room_players p on p.id = x.player_id
             where x.round_id = p_round_id and x.player_id = p_player and x.status = 'pending' and p.room_id = p_room) then
    if p_ok then
      perform private.mark_correct(p_room, p_round_id, p_player);
    else
      update public.round_players set wrong_guesses = wrong_guesses + 1,
        status = case when (r.rules ->> 'guessLimit')::int > 0 and wrong_guesses + 1 >= (r.rules ->> 'guessLimit')::int then 'out' else 'revealed' end
      where round_id = p_round_id and player_id = p_player;
      perform private.rescore(r.rules, p_round_id, p_player);
    end if;
  end if;
  return private.done(p_room, me.id);
end $$;

create or replace function public.count_question(p_room uuid, p_round_id uuid, p_action uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room); x public.round_players; r public.rooms;
begin
  x := private.my_turn(p_room, p_round_id, me.id);
  select * into r from public.rooms where id = p_room;
  if x.status in ('hidden', 'revealed') and private.once(me.id, p_action) then
    if (r.rules ->> 'questionLimit')::int > 0 and x.questions >= (r.rules ->> 'questionLimit')::int then perform private.fail('NO_QUESTIONS_LEFT'); end if;
    update public.round_players set questions = questions + 1 where round_id = p_round_id and player_id = me.id;
    if r.turn_player_id = me.id then update public.rooms set turn_player_id = private.next_turn(r, me.id) where id = p_room; end if;
  end if;
  return private.done(p_room, me.id);
end $$;

create or replace function public.pass_turn(p_room uuid, p_from uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room); r public.rooms;
begin
  select * into r from public.rooms where id = p_room;
  if me.id is distinct from r.host_id and me.id is distinct from r.turn_player_id then perform private.fail('NOT_HOST'); end if;
  if r.status = 'playing' and r.turn_player_id = p_from then
    update public.rooms set turn_player_id = private.next_turn(r, p_from) where id = p_room;
  end if;
  return private.done(p_room, me.id);
end $$;

-- Returns hints 1..p_count. Asking again for the same count is free.
create or replace function public.get_hints(p_room uuid, p_round_id uuid, p_count int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.room_players := private.enter(p_room); x public.round_players; v text[];
begin
  x := private.my_turn(p_room, p_round_id, me.id);
  if not (select (rules ->> 'hints')::boolean from public.rooms where id = p_room) then perform private.fail('HINTS_OFF'); end if;
  select x.hints || ('Initials: ' || string_agg(upper(left(w, 1)), ' ')) into v from regexp_split_to_table(btrim(x.name), '\s+') w;
  if p_count > cardinality(v) then perform private.fail('NO_MORE_HINTS'); end if;
  if p_count > x.hints_used then
    update public.round_players set hints_used = p_count where round_id = p_round_id and player_id = me.id;
    perform private.bump(p_room);
  end if;
  return jsonb_build_object('hints', to_jsonb(v[1:greatest(p_count, 0)]), 'total', cardinality(v));
end $$;

-- ---------------------------------------------------------------- PUBLIC API: shared decks
create or replace function public.share_deck(p_name text, p_cards jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.uid(); v_name text := private.clean_text(p_name, 40); v_cards jsonb; v_code text; v_text text;
begin
  perform private.rate_limit('share:' || v_uid, 10, 3600);
  if coalesce((private.config('features') ->> 'deckSharing')::boolean, true) is false then perform private.fail('SHARING_OFF'); end if;
  if v_name = '' or jsonb_typeof(p_cards) is distinct from 'array' or jsonb_array_length(p_cards) not between 1 and 500 then perform private.fail('DECK_INVALID'); end if;
  if (select count(*) from public.shared_decks where owner_id = v_uid and expires_at > now()) >= 50 then perform private.fail('RATE_LIMITED'); end if;
  -- Rebuilt field by field: nothing unexpected is stored.
  select jsonb_agg(jsonb_build_object('name', n, 'difficulty', case when c ->> 'difficulty' in ('easy', 'medium', 'hard') then c ->> 'difficulty' else 'medium' end, 'hint', private.clean_text(c ->> 'hint', 120))),
         string_agg(n || ' ' || private.clean_text(c ->> 'hint', 120), ' . ')
    into v_cards, v_text
  from jsonb_array_elements(p_cards) c, lateral (select private.clean_text(c ->> 'name', 60) as n) t where private.name_key(n) <> '';
  if v_cards is null then perform private.fail('DECK_INVALID'); end if;
  perform private.check_text(v_name || ' . ' || v_text);
  perform private.seen_guest(v_uid);
  loop
    v_code := private.new_code(10);
    insert into public.shared_decks (code, owner_id, name, cards) values (v_code, v_uid, v_name, v_cards) on conflict do nothing;
    exit when found;
  end loop;
  return v_code;
end $$;

create or replace function public.get_shared_deck(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.shared_decks;
begin
  perform private.rate_limit('deck:' || private.uid(), 20, 60);
  perform private.rate_limit('deck-ip:' || private.ip_key(), 120, 60);
  select * into d from public.shared_decks where code = regexp_replace(upper(coalesce(p_code, '')), '[^0-9A-Z]', '', 'g') and not hidden and expires_at > now();
  if d.code is null then return jsonb_build_object('error', 'DECK_NOT_FOUND'); end if;
  return jsonb_build_object('code', d.code, 'name', d.name, 'cards', d.cards);
end $$;

create or replace function public.unshare_deck(p_code text) returns void
language sql security definer set search_path = '' as $$
  delete from public.shared_decks where code = p_code and owner_id = private.uid();
$$;

-- ---------------------------------------------------------------- PUBLIC API: reports and privacy
create or replace function public.submit_report(p_kind text, p_target text, p_content text, p_reason text, p_details text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_content text := private.clean_text(p_content, 200);
begin
  perform private.rate_limit('report:' || coalesce(auth.uid()::text, private.ip_key()), 10, 3600);
  if p_kind = 'player' then -- record what the server knows, not what the reporter typed
    select nickname into v_content from public.room_players where id::text = p_target
      and room_id in (select room_id from public.room_players where user_id = auth.uid());
    if v_content is null then perform private.fail('TARGET_NOT_IN_ROOM'); end if;
  end if;
  insert into public.reports (kind, target_id, content, reason, details, reporter_id)
  values (p_kind, left(p_target, 80), v_content, p_reason, private.clean_text(p_details, 500), auth.uid());
  -- Three different people reporting a shared deck takes it offline until it is reviewed.
  if p_kind = 'deck' and (select count(distinct reporter_id) from public.reports where kind = 'deck' and target_id = p_target and status = 'open') >= 3 then
    update public.shared_decks set hidden = true where code = p_target;
  end if;
end $$;

-- Erases everything the server holds about the calling guest, including the guest account itself.
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.uid(); v_room uuid;
begin
  for v_room in select room_id from public.room_players where user_id = v_uid and status = 'active' loop
    perform public.leave_room(v_room);
  end loop;
  delete from public.shared_decks where owner_id = v_uid;
  delete from public.room_players where user_id = v_uid;
  delete from public.guest_sessions where user_id = v_uid;
  delete from auth.users where id = v_uid and is_anonymous;
end $$;

-- ---------------------------------------------------------------- PUBLIC API: configuration, content and ads (no sign-in)
create or replace function public.get_public_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_object_agg(key, value) from public.app_config), '{}')
    || jsonb_build_object(
      'identityVersion', (select last_value from private.identity_version),
      'hiddenCategoryIds', (select coalesce(jsonb_agg(id), '[]') from public.categories where not active));
$$;

create or replace function public.get_identity_deck() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'version', (select last_value from private.identity_version),
    'categories', (select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'group', grp, 'includes', includes) order by sort) from public.categories where active),
    'identities', (select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'difficulty', i.difficulty, 'decades', i.decades, 'hint', i.hint,
        'image', case when i.image_url is not null then jsonb_build_object('url', i.image_url, 'credit', i.image_credit) end,
        'cats', (select coalesce(jsonb_agg(ic.category_id), '[]') from public.identity_categories ic where ic.identity_id = i.id)))
      from public.identities i where i.active));
$$;

create or replace function public.get_campaigns() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'sponsor', sponsor, 'headline', headline, 'kind', kind, 'mediaUrl', media_url,
    'clickUrl', click_url, 'seconds', seconds, 'weight', weight, 'placements', placements)), '[]')
  from public.ad_campaigns where status = 'live' and approved and starts_at <= now() and (ends_at is null or ends_at > now());
$$;

create or replace function public.record_ad_event(p_campaign uuid, p_placement text, p_kind text, p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rate_limit('ad:' || private.ip_key(), 120, 3600);
  if p_kind not in ('impression', 'complete', 'click') then return; end if;
  if not exists (select 1 from public.ad_campaigns where id = p_campaign and p_placement = any (placements) and status in ('live', 'paused')) then return; end if;
  insert into public.ad_event_ids (id, kind) values (p_event, p_kind) on conflict do nothing;
  if not found then return; end if;
  -- A completed view or click only counts if that same showing was counted first.
  if p_kind <> 'impression' and not exists (select 1 from public.ad_event_ids where id = p_event and kind = 'impression') then return; end if;
  insert into public.ad_stats_daily as s (campaign_id, day, placement, impressions, completes, clicks)
  values (p_campaign, current_date, p_placement, (p_kind = 'impression')::int, (p_kind = 'complete')::int, (p_kind = 'click')::int)
  on conflict (campaign_id, day, placement) do update set
    impressions = s.impressions + excluded.impressions, completes = s.completes + excluded.completes, clicks = s.clicks + excluded.clicks;
end $$;

-- ---------------------------------------------------------------- expiry
create or replace function private.cleanup() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.rooms where last_activity_at < now() - interval '6 hours' or (status = 'ended' and last_activity_at < now() - interval '1 hour');
  delete from public.rate_limits where window_start < now() - interval '2 hours';
  delete from public.ad_event_ids where at < now() - interval '2 days';
  delete from public.action_log where at < now() - interval '1 day';
  delete from public.shared_decks where expires_at < now();
  delete from public.reports where status <> 'open' and resolved_at < now() - interval '180 days';
  delete from public.audit_log where at < now() - interval '2 years';
  delete from auth.users u where u.is_anonymous
    and greatest(u.created_at, u.last_sign_in_at, (select g.last_seen_at from public.guest_sessions g where g.user_id = u.id)) < now() - interval '30 days'
    and not exists (select 1 from public.shared_decks d where d.owner_id = u.id);
end $$;
create extension if not exists pg_cron;
select cron.schedule('podcast-game-cleanup', '17 * * * *', 'select private.cleanup()');

-- ---------------------------------------------------------------- live updates: only a room's own players may listen
create or replace function private.can_listen(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.room_players p where p.user_id = (select auth.uid()) and p.status = 'active' and 'room:' || p.room_id = p_topic);
$$;
create policy room_members_listen on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select private.can_listen(realtime.topic())));

-- ---------------------------------------------------------------- grants
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
-- name_key is used by a generated column, so it runs as whoever edits an identity.
grant execute on function private.is_admin(), private.can_listen(text), private.name_key(text) to authenticated;
do $$
declare f text;
begin
  foreach f in array array['create_room', 'join_room', 'get_room_state', 'update_room', 'set_ready', 'start_round', 'end_round', 'pause_round', 'reset_scores',
    'remove_player', 'transfer_host', 'leave_room', 'end_room', 'reveal_identity', 'skip_identity', 'submit_guess', 'confirm_guess', 'count_question',
    'pass_turn', 'get_hints', 'share_deck', 'get_shared_deck', 'unshare_deck', 'delete_my_data'] loop
    execute format('grant execute on function public.%I to authenticated', f);
  end loop;
  foreach f in array array['get_public_config', 'get_identity_deck', 'get_campaigns', 'record_ad_event', 'submit_report'] loop
    execute format('grant execute on function public.%I to anon, authenticated', f);
  end loop;
end $$;
