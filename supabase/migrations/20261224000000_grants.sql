-- Newer Supabase projects no longer grant table privileges to the API roles by
-- default, so every privilege is stated here explicitly. Row-level security
-- still decides which rows each role can touch; column grants in the init
-- migration decide which columns can be written.

-- Server role (edge functions, keepalive-free admin work): full access.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Nobody on the public API needs these.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- Public read (RLS filters private rows, e.g. private lists).
grant select on public.games, public.profiles, public.entries, public.logs,
  public.review_likes, public.comments, public.lists, public.list_items,
  public.list_likes, public.follows
  to anon, authenticated;

-- The cache is only for the edge function.
revoke all on public.igdb_cache from anon, authenticated;

-- Signed-in users may delete their own rows (RLS checks ownership).
grant delete on public.entries, public.logs, public.review_likes, public.comments,
  public.lists, public.list_items, public.list_likes, public.follows
  to authenticated;

grant usage on all sequences in schema public to authenticated;
