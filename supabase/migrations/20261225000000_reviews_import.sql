-- One review per game per member. Diary entries without a review (replays, quick logs) stay unlimited.
create unique index if not exists logs_one_review on public.logs (user_id, game_id) where review is not null;

-- Stats now include how many times a game has been logged and reviewed.
create or replace function public.game_stats(gid bigint) returns json
language sql stable set search_path = '' as $$
  select json_build_object(
    'played',  count(*) filter (where status in ('played', 'playing', 'dropped')),
    'playing', count(*) filter (where status = 'playing'),
    'backlog', count(*) filter (where status = 'backlog'),
    'likes',   count(*) filter (where liked),
    'ratings', count(rating),
    'avg',     round(avg(rating)::numeric / 2, 2),
    'logs',    (select count(*) from public.logs where game_id = gid),
    'reviews', (select count(*) from public.logs where game_id = gid and review is not null),
    'lists',   (select count(*) from public.list_items li join public.lists l on l.id = li.list_id where li.game_id = gid and l.is_public),
    'hist',    (select json_agg(coalesce(x.c, 0) order by r)
                  from generate_series(1, 10) r
                  left join (select rating, count(*) c from public.entries where game_id = gid group by rating) x on x.rating = r)
  ) from public.entries where game_id = gid
$$;

-- The per-row hourly rate limit would stop a library import, so the import function (and only it)
-- switches it off for its own transaction. A transaction-local setting can't be set through the API.
create or replace function public.rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lim int := tg_argv[0]::int;
  col text := tg_argv[1];
  cnt int;
begin
  if current_setting('savepoint.bulk_import', true) = 'on' then return new; end if;
  execute format('select count(*) from %I.%I where %I = $1 and created_at > now() - interval ''1 hour''',
                 tg_table_schema, tg_table_name, col)
    into cnt using auth.uid();
  if cnt >= lim then
    raise exception 'You are doing that too often. Please wait a little and try again.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create table if not exists public.imports (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles on delete cascade,
  source      text not null check (source in ('steam')),
  added       int not null,
  created_at  timestamptz not null default now()
);
create index if not exists imports_user_idx on public.imports (user_id, created_at desc);
alter table public.imports enable row level security;
create policy "read own imports" on public.imports for select using (auth.uid() = user_id);
revoke all on public.imports from anon, authenticated;
grant select on public.imports to authenticated;
grant all on public.imports to service_role;

-- Adds games from an external library. Existing entries are never overwritten, games must already
-- be known (the import lookup stores them), and each member can import once every ten minutes.
create or replace function public.import_entries(items jsonb, source text default 'steam') returns int
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then raise exception 'Sign in to import your games.' using errcode = 'P0001'; end if;
  if not public.mfa_ok() then raise exception 'Confirm with your authenticator app first.' using errcode = 'P0001'; end if;
  if source <> 'steam' then raise exception 'Unknown import source.' using errcode = 'P0001'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then raise exception 'Choose at least one game.' using errcode = 'P0001'; end if;
  if jsonb_array_length(items) > 5000 then raise exception 'That is more than 5,000 games. Import in parts.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.imports where user_id = uid and created_at > now() - interval '10 minutes') then
    raise exception 'You imported recently. Try again in a few minutes.' using errcode = 'P0001';
  end if;

  perform set_config('savepoint.bulk_import', 'on', true);
  insert into public.entries (user_id, game_id, status)
  select distinct on (gid) uid, gid, st
  from (
    select (x->>'game_id')::bigint as gid, x->>'status' as st
    from jsonb_array_elements(items) x
    where jsonb_typeof(x->'game_id') = 'number' and (x->>'status') in ('played', 'playing', 'backlog', 'dropped')
  ) v
  where exists (select 1 from public.games g where g.id = v.gid)
  on conflict (user_id, game_id) do nothing;
  get diagnostics n = row_count;
  perform set_config('savepoint.bulk_import', 'off', true);

  insert into public.imports (user_id, source, added) values (uid, source, n);
  return n;
end $$;
revoke execute on function public.import_entries(jsonb, text) from public, anon;
grant execute on function public.import_entries(jsonb, text) to authenticated;

-- Linked Steam account, verified through Steam sign-in by the edge function (service role only;
-- members can't write this column themselves). Public on the profile as a link.
alter table public.profiles add column if not exists steam_id text unique check (steam_id ~ '^[0-9]{17}$');
alter table public.profiles add column if not exists steam_linked_at timestamptz;

create or replace function public.unlink_steam() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set steam_id = null, steam_linked_at = null where id = auth.uid();
$$;
revoke execute on function public.unlink_steam() from public, anon;
grant execute on function public.unlink_steam() to authenticated;
