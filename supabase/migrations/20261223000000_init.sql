-- Savepoint schema
-- Security model:
--   * Row Level Security on every table. Anonymous visitors can read public data only.
--   * Signed-in users can only write rows they own (user_id defaults to auth.uid()).
--   * Column-level grants stop clients from touching counters, ids and timestamps.
--   * The games table and IGDB cache are written only by the edge function (service role).
--   * Per-user hourly rate limits on every write path that creates rows.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- games
create table public.games (
  id          bigint primary key,
  slug        text not null,
  name        text not null,
  cover_id    text,
  year        smallint,
  updated_at  timestamptz not null default now()
);
create index games_slug_idx on public.games (slug);
alter table public.games enable row level security;
create policy "games are public" on public.games for select using (true);

create table public.igdb_cache (
  key         text primary key,
  data        jsonb,
  expires_at  timestamptz not null
);
alter table public.igdb_cache enable row level security; -- no policies: service role only

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id            uuid primary key references auth.users on delete cascade,
  username      text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name  text check (char_length(display_name) <= 40),
  bio           text check (char_length(bio) <= 300),
  location      text check (char_length(location) <= 40),
  website       text check (char_length(website) <= 120 and website ~ '^https?://[^\s<>"]+$'),
  avatar_url    text check (char_length(avatar_url) <= 500 and avatar_url ~ '^https://'),
  favorites     bigint[] not null default '{}' check (cardinality(favorites) <= 4),
  onboarded     boolean not null default false,
  created_at    timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "profiles are public" on public.profiles for select using (true);
create policy "edit own profile" on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (username, display_name, bio, location, website, avatar_url, favorites, onboarded)
  on public.profiles to authenticated;

create or replace function public.check_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.username in ('admin','administrator','savepoint','support','moderator','staff','system','root','official') then
    raise exception 'That username is reserved.' using errcode = '23514';
  end if;
  if cardinality(new.favorites) > 0 and
     (select count(*) from public.games g where g.id = any(new.favorites)) <> cardinality(new.favorites) then
    raise exception 'Unknown game in favorites.' using errcode = '23503';
  end if;
  if (select count(distinct x) from unnest(new.favorites) x) <> cardinality(new.favorites) then
    raise exception 'Duplicate favorite.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger profiles_check before insert or update on public.profiles
  for each row execute function public.check_profile();

-- Create a profile for every new auth user.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wanted text := lower(coalesce(new.raw_user_meta_data->>'username', ''));
  base text;
  candidate text;
  tries int := 0;
  avatar text := new.raw_user_meta_data->>'avatar_url';
begin
  if wanted ~ '^[a-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles where username = wanted) then
    candidate := wanted;
  else
    base := left(regexp_replace(lower(coalesce(
      nullif(new.raw_user_meta_data->>'full_name', ''),
      split_part(new.email, '@', 1), 'player')), '[^a-z0-9_]', '', 'g'), 14);
    if char_length(base) < 3 then base := 'player'; end if;
    candidate := base;
    while exists (select 1 from public.profiles where username = candidate)
       or candidate in ('admin','administrator','savepoint','support','moderator','staff','system','root','official') loop
      tries := tries + 1;
      candidate := base || (floor(random() * 90000) + 10000)::int::text;
      if tries > 25 then candidate := 'player' || substr(md5(new.id::text), 1, 12); exit; end if;
    end loop;
  end if;

  insert into public.profiles (id, username, display_name, avatar_url, onboarded)
  values (
    new.id,
    candidate,
    left(nullif(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'), ''), 40),
    case when avatar ~ '^https://' and char_length(avatar) <= 500 then avatar end,
    candidate = wanted
  );
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- rate limiting
create or replace function public.rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lim int := tg_argv[0]::int;
  col text := tg_argv[1];
  cnt int;
begin
  execute format('select count(*) from %I.%I where %I = $1 and created_at > now() - interval ''1 hour''',
                 tg_table_schema, tg_table_name, col)
    into cnt using auth.uid();
  if cnt >= lim then
    raise exception 'You are doing that too often. Please wait a little and try again.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- entries (status / like / rating per game)
create table public.entries (
  user_id     uuid not null default auth.uid() references public.profiles on delete cascade,
  game_id     bigint not null references public.games,
  status      text check (status in ('played', 'playing', 'backlog', 'dropped')),
  liked       boolean not null default false,
  rating      smallint check (rating between 1 and 10),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index entries_game_idx on public.entries (game_id);
create index entries_user_updated_idx on public.entries (user_id, updated_at desc);
alter table public.entries enable row level security;
create policy "entries are public" on public.entries for select using (true);
create policy "insert own entries" on public.entries for insert with check (auth.uid() = user_id);
create policy "update own entries" on public.entries for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete own entries" on public.entries for delete using (auth.uid() = user_id);
revoke insert, update on public.entries from anon, authenticated;
grant insert (game_id, status, liked, rating), update (game_id, status, liked, rating) on public.entries to authenticated;
create trigger entries_rate before insert on public.entries
  for each row execute function public.rate_limit('400', 'user_id');

create or replace function public.touch_updated() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger entries_touch before update on public.entries for each row execute function public.touch_updated();

-- ---------------------------------------------------------------- logs (diary entries and reviews)
create table public.logs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references public.profiles on delete cascade,
  game_id        bigint not null references public.games,
  played_on      date check (played_on between date '1970-01-01' and current_date + 1),
  rating         smallint check (rating between 1 and 10),
  liked          boolean not null default false,
  review         text check (char_length(review) between 1 and 8000),
  spoilers       boolean not null default false,
  replay         boolean not null default false,
  platform       text check (char_length(platform) <= 60),
  like_count     int not null default 0,
  comment_count  int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index logs_game_idx on public.logs (game_id, like_count desc);
create index logs_user_idx on public.logs (user_id, created_at desc);
create index logs_created_idx on public.logs (created_at desc);
alter table public.logs enable row level security;
create policy "logs are public" on public.logs for select using (true);
create policy "insert own logs" on public.logs for insert with check (auth.uid() = user_id);
create policy "update own logs" on public.logs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete own logs" on public.logs for delete using (auth.uid() = user_id);
revoke insert, update on public.logs from anon, authenticated;
grant insert (game_id, played_on, rating, liked, review, spoilers, replay, platform),
      update (played_on, rating, liked, review, spoilers, replay, platform) on public.logs to authenticated;
create trigger logs_rate before insert on public.logs for each row execute function public.rate_limit('60', 'user_id');
create trigger logs_touch before update on public.logs for each row execute function public.touch_updated();

-- Logging a game marks it played and carries the rating and like onto the entry.
create or replace function public.sync_entry_from_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.entries as e (user_id, game_id, status, rating, liked)
  values (new.user_id, new.game_id, 'played', new.rating, new.liked)
  on conflict (user_id, game_id) do update
    set status = case when e.status = 'playing' then 'playing' else 'played' end,
        rating = coalesce(excluded.rating, e.rating),
        liked  = e.liked or excluded.liked;
  return new;
end $$;
create trigger logs_sync after insert or update of rating, liked on public.logs
  for each row execute function public.sync_entry_from_log();

-- ---------------------------------------------------------------- review likes and comments
create table public.review_likes (
  user_id     uuid not null default auth.uid() references public.profiles on delete cascade,
  log_id      uuid not null references public.logs on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, log_id)
);
alter table public.review_likes enable row level security;
create policy "review likes are public" on public.review_likes for select using (true);
create policy "like as self" on public.review_likes for insert with check (auth.uid() = user_id);
create policy "unlike as self" on public.review_likes for delete using (auth.uid() = user_id);
revoke insert, update on public.review_likes from anon, authenticated;
grant insert (log_id) on public.review_likes to authenticated;
create trigger review_likes_rate before insert on public.review_likes for each row execute function public.rate_limit('300', 'user_id');

create table public.comments (
  id          uuid primary key default gen_random_uuid(),
  log_id      uuid not null references public.logs on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles on delete cascade,
  body        text not null check (char_length(trim(body)) between 1 and 1000),
  created_at  timestamptz not null default now()
);
create index comments_log_idx on public.comments (log_id, created_at);
alter table public.comments enable row level security;
create policy "comments are public" on public.comments for select using (true);
create policy "comment as self" on public.comments for insert with check (auth.uid() = user_id);
create policy "delete own comment or on own review" on public.comments for delete using (
  auth.uid() = user_id or auth.uid() = (select l.user_id from public.logs l where l.id = log_id));
revoke insert, update on public.comments from anon, authenticated;
grant insert (log_id, body) on public.comments to authenticated;
create trigger comments_rate before insert on public.comments for each row execute function public.rate_limit('60', 'user_id');

create or replace function public.count_log_children() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'review_likes' then
    update public.logs set like_count = (select count(*) from public.review_likes where log_id = coalesce(new.log_id, old.log_id))
      where id = coalesce(new.log_id, old.log_id);
  else
    update public.logs set comment_count = (select count(*) from public.comments where log_id = coalesce(new.log_id, old.log_id))
      where id = coalesce(new.log_id, old.log_id);
  end if;
  return null;
end $$;
create trigger review_likes_count after insert or delete on public.review_likes for each row execute function public.count_log_children();
create trigger comments_count after insert or delete on public.comments for each row execute function public.count_log_children();

-- ---------------------------------------------------------------- lists
create table public.lists (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references public.profiles on delete cascade,
  title        text not null check (char_length(trim(title)) between 1 and 100),
  description  text check (char_length(description) <= 2000),
  ranked       boolean not null default false,
  is_public    boolean not null default true,
  like_count   int not null default 0,
  item_count   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index lists_user_idx on public.lists (user_id, updated_at desc);
create index lists_popular_idx on public.lists (like_count desc) where is_public;
alter table public.lists enable row level security;
create policy "public lists or own" on public.lists for select using (is_public or auth.uid() = user_id);
create policy "create own list" on public.lists for insert with check (auth.uid() = user_id);
create policy "edit own list" on public.lists for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete own list" on public.lists for delete using (auth.uid() = user_id);
revoke insert, update on public.lists from anon, authenticated;
grant insert (title, description, ranked, is_public), update (title, description, ranked, is_public) on public.lists to authenticated;
create trigger lists_rate before insert on public.lists for each row execute function public.rate_limit('20', 'user_id');
create trigger lists_touch before update on public.lists for each row execute function public.touch_updated();

create table public.list_items (
  list_id   uuid not null references public.lists on delete cascade,
  game_id   bigint not null references public.games,
  position  int not null default 0 check (position between 0 and 10000),
  note      text check (char_length(note) <= 500),
  primary key (list_id, game_id)
);
create index list_items_game_idx on public.list_items (game_id);
alter table public.list_items enable row level security;
create policy "items of visible lists" on public.list_items for select using (
  exists (select 1 from public.lists l where l.id = list_id and (l.is_public or l.user_id = auth.uid())));
create policy "add to own list" on public.list_items for insert with check (
  exists (select 1 from public.lists l where l.id = list_id and l.user_id = auth.uid()));
create policy "edit own list items" on public.list_items for update using (
  exists (select 1 from public.lists l where l.id = list_id and l.user_id = auth.uid()));
create policy "remove from own list" on public.list_items for delete using (
  exists (select 1 from public.lists l where l.id = list_id and l.user_id = auth.uid()));
revoke insert, update on public.list_items from anon, authenticated;
grant insert (list_id, game_id, position, note), update (position, note) on public.list_items to authenticated;

create or replace function public.count_list_items() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lid uuid := coalesce(new.list_id, old.list_id); n int;
begin
  select count(*) into n from public.list_items where list_id = lid;
  if tg_op = 'INSERT' and n > 1000 then raise exception 'Lists are limited to 1,000 games.' using errcode = 'P0001'; end if;
  update public.lists set item_count = n, updated_at = now() where id = lid;
  return null;
end $$;
create trigger list_items_count after insert or delete on public.list_items for each row execute function public.count_list_items();

create table public.list_likes (
  user_id     uuid not null default auth.uid() references public.profiles on delete cascade,
  list_id     uuid not null references public.lists on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, list_id)
);
alter table public.list_likes enable row level security;
create policy "list likes are public" on public.list_likes for select using (true);
create policy "like list as self" on public.list_likes for insert with check (
  auth.uid() = user_id and exists (select 1 from public.lists l where l.id = list_id and l.is_public));
create policy "unlike list as self" on public.list_likes for delete using (auth.uid() = user_id);
revoke insert, update on public.list_likes from anon, authenticated;
grant insert (list_id) on public.list_likes to authenticated;
create trigger list_likes_rate before insert on public.list_likes for each row execute function public.rate_limit('300', 'user_id');

create or replace function public.count_list_likes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lid uuid := coalesce(new.list_id, old.list_id);
begin
  update public.lists set like_count = (select count(*) from public.list_likes where list_id = lid) where id = lid;
  return null;
end $$;
create trigger list_likes_count after insert or delete on public.list_likes for each row execute function public.count_list_likes();

-- ---------------------------------------------------------------- follows
create table public.follows (
  follower    uuid not null default auth.uid() references public.profiles on delete cascade,
  followee    uuid not null references public.profiles on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index follows_followee_idx on public.follows (followee);
alter table public.follows enable row level security;
create policy "follows are public" on public.follows for select using (true);
create policy "follow as self" on public.follows for insert with check (auth.uid() = follower);
create policy "unfollow as self" on public.follows for delete using (auth.uid() = follower);
revoke insert, update on public.follows from anon, authenticated;
grant insert (followee) on public.follows to authenticated;
create trigger follows_rate before insert on public.follows for each row execute function public.rate_limit('200', 'follower');

-- ---------------------------------------------------------------- reports (moderation queue, write-only for users)
create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter    uuid not null default auth.uid() references public.profiles on delete cascade,
  kind        text not null check (kind in ('review', 'comment', 'list', 'profile')),
  target      text not null check (char_length(target) <= 64),
  reason      text not null check (char_length(reason) between 1 and 500),
  created_at  timestamptz not null default now()
);
alter table public.reports enable row level security;
create policy "file reports as self" on public.reports for insert with check (auth.uid() = reporter);
revoke insert, update, select on public.reports from anon, authenticated;
grant insert (kind, target, reason) on public.reports to authenticated;
create trigger reports_rate before insert on public.reports for each row execute function public.rate_limit('20', 'reporter');

-- ---------------------------------------------------------------- read helpers (RPC)
create or replace function public.game_stats(gid bigint) returns json
language sql stable set search_path = '' as $$
  select json_build_object(
    'played',  count(*) filter (where status in ('played', 'playing', 'dropped')),
    'playing', count(*) filter (where status = 'playing'),
    'backlog', count(*) filter (where status = 'backlog'),
    'likes',   count(*) filter (where liked),
    'ratings', count(rating),
    'avg',     round(avg(rating)::numeric / 2, 2),
    'lists',   (select count(*) from public.list_items li join public.lists l on l.id = li.list_id where li.game_id = gid and l.is_public),
    'hist',    (select json_agg(coalesce(x.c, 0) order by r)
                  from generate_series(1, 10) r
                  left join (select rating, count(*) c from public.entries where game_id = gid group by rating) x on x.rating = r)
  ) from public.entries where game_id = gid
$$;

create or replace function public.profile_stats(uid uuid) returns json
language sql stable set search_path = '' as $$
  select json_build_object(
    'games',     (select count(*) from public.entries where user_id = uid and status in ('played', 'playing', 'dropped')),
    'this_year', (select count(distinct game_id) from public.logs where user_id = uid and played_on >= date_trunc('year', current_date)),
    'backlog',   (select count(*) from public.entries where user_id = uid and status = 'backlog'),
    'reviews',   (select count(*) from public.logs where user_id = uid and review is not null),
    'lists',     (select count(*) from public.lists where user_id = uid and (is_public or auth.uid() = uid)),
    'likes',     (select count(*) from public.entries where user_id = uid and liked),
    'following', (select count(*) from public.follows where follower = uid),
    'followers', (select count(*) from public.follows where followee = uid),
    'hist',      (select json_agg(coalesce(x.c, 0) order by r)
                    from generate_series(1, 10) r
                    left join (select rating, count(*) c from public.entries where user_id = uid group by rating) x on x.rating = r)
  )
$$;

-- Diary entries from people the caller follows.
create or replace function public.feed(cursor_ts timestamptz default now(), lim int default 30)
returns setof public.logs language sql stable set search_path = '' as $$
  select l.* from public.logs l
  where l.user_id in (select followee from public.follows where follower = auth.uid())
    and l.created_at < cursor_ts
  order by l.created_at desc
  limit least(lim, 60)
$$;

-- Reviews with the most likes in a recent window.
create or replace function public.popular_reviews(days int default 7, lim int default 12)
returns setof public.logs language sql stable set search_path = '' as $$
  select * from public.logs
  where review is not null and created_at > now() - make_interval(days => least(days, 3650))
  order by like_count desc, comment_count desc, created_at desc
  limit least(lim, 60)
$$;

-- Games most logged by members recently.
create or replace function public.community_trending(days int default 7, lim int default 24)
returns table (game_id bigint, plays bigint) language sql stable set search_path = '' as $$
  select game_id, count(*) plays from public.logs
  where created_at > now() - make_interval(days => least(days, 365))
  group by game_id order by plays desc limit least(lim, 100)
$$;

-- Members who love what you love also loved...
create or replace function public.co_liked(lim int default 40)
returns table (game_id bigint, score double precision, because bigint[]) language sql stable set search_path = '' as $$
  with mine as (
    select game_id from public.entries where user_id = auth.uid() and (liked or rating >= 8)
  ), seen as (
    select game_id from public.entries where user_id = auth.uid()
  ), peers as (
    select e.user_id, count(*)::double precision overlap, array_agg(e.game_id) shared
    from public.entries e join mine m using (game_id)
    where e.user_id <> auth.uid() and (e.liked or e.rating >= 8)
    group by e.user_id order by overlap desc limit 300
  )
  select e.game_id, sum(p.overlap) score, (array_agg(p.shared[1]))[1:3]
  from public.entries e join peers p using (user_id)
  where (e.liked or e.rating >= 8) and e.game_id not in (select game_id from seen)
  group by e.game_id order by score desc limit least(lim, 100)
$$;

create or replace function public.popular_members(lim int default 24)
returns table (id uuid, username text, display_name text, avatar_url text, followers bigint, games bigint, reviews bigint)
language sql stable set search_path = '' as $$
  select p.id, p.username, p.display_name, p.avatar_url,
    (select count(*) from public.follows f where f.followee = p.id) followers,
    (select count(*) from public.entries e where e.user_id = p.id and e.status in ('played','playing','dropped')) games,
    (select count(*) from public.logs l where l.user_id = p.id and l.review is not null) reviews
  from public.profiles p
  order by followers desc, reviews desc, games desc
  limit least(lim, 100)
$$;

-- Lets a user permanently delete their own account and everything they made.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;

-- Trigger-only functions must never be callable over the API.
revoke execute on function public.handle_new_user(), public.rate_limit(), public.check_profile(),
  public.sync_entry_from_log(), public.count_log_children(), public.count_list_items(),
  public.count_list_likes(), public.touch_updated() from public, anon, authenticated;

-- ---------------------------------------------------------------- avatar storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "avatar upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatar update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and owner = auth.uid());
create policy "avatar delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and owner = auth.uid());
create policy "avatar read own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and owner = auth.uid());

-- ---------------------------------------------------------------- enforce 2FA at the database
-- If a member has turned on two-factor authentication, writes from a session that has not
-- passed the second factor (aal1) are refused, even if someone steals their password.
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified')
$$;

do $$
declare t text; c text;
begin
  foreach t in array array['profiles','entries','logs','review_likes','comments','lists','list_items','list_likes','follows','reports'] loop
    foreach c in array array['insert','update','delete'] loop
      execute format('create policy "mfa %s" on public.%I as restrictive for %s to authenticated %s',
        c, t, c, case when c = 'insert' then 'with check (public.mfa_ok())' else 'using (public.mfa_ok())' end);
    end loop;
  end loop;
end $$;
