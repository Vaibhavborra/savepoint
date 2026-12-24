import { supabase } from './supabase';
import type { Comment, Entry, GameStats, List, Log, MiniProfile, Profile, ProfileStats, Status } from './types';

const P = 'profile:profiles(id,username,display_name,avatar_url)';
const G = 'game:games(id,slug,name,cover_id,year)';
const LOG = `*,${P},${G}`;

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw r.error;
  return r.data as T;
}
const uid = async () => {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('Not signed in.');
  return id;
};

// ------------------------------------------------------------ profiles
export const profileByUsername = async (username: string) =>
  ok(await supabase.from('profiles').select('*').eq('username', username.toLowerCase()).maybeSingle()) as Profile | null;
export const profileById = async (id: string) =>
  ok(await supabase.from('profiles').select('*').eq('id', id).maybeSingle()) as Profile | null;
export const profileStats = async (id: string) => ok(await supabase.rpc('profile_stats', { uid: id })) as ProfileStats;
export const updateProfile = async (patch: Partial<Profile>) =>
  ok(await supabase.from('profiles').update(patch).eq('id', await uid()).select().single()) as Profile;
export const usernameFree = async (u: string) =>
  !(ok(await supabase.from('profiles').select('id').eq('username', u).maybeSingle()));
export const searchMembers = async (q: string) => {
  const s = q.replace(/[%_,()\\]/g, '').slice(0, 40);
  if (!s) return [];
  return ok(await supabase.from('profiles').select('id,username,display_name,avatar_url')
    .or(`username.ilike.%${s}%,display_name.ilike.%${s}%`).limit(8)) as MiniProfile[];
};
export const popularMembers = async () =>
  ok(await supabase.rpc('popular_members', { lim: 30 })) as (MiniProfile & { followers: number; games: number; reviews: number })[];

// ------------------------------------------------------------ entries
export const myEntry = async (gameId: number) => {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  return ok(await supabase.from('entries').select('*').eq('user_id', data.session.user.id).eq('game_id', gameId).maybeSingle()) as Entry | null;
};
export const myEntries = async (ids: number[]) => {
  const { data } = await supabase.auth.getSession();
  if (!data.session || !ids.length) return [] as Entry[];
  return ok(await supabase.from('entries').select('*').eq('user_id', data.session.user.id).in('game_id', ids)) as Entry[];
};
export const setEntry = async (gameId: number, patch: { status?: Status | null; liked?: boolean; rating?: number | null }) =>
  ok(await supabase.from('entries').upsert({ game_id: gameId, ...patch }, { onConflict: 'user_id,game_id' }).select().single()) as Entry;
export const userEntries = async (userId: string, opts: { status?: Status | 'any-played'; liked?: boolean; rated?: boolean; sort?: 'recent' | 'rating'; from?: number; to?: number }) => {
  let q = supabase.from('entries').select(`*,${G}`).eq('user_id', userId);
  if (opts.status === 'any-played') q = q.in('status', ['played', 'playing', 'dropped']);
  else if (opts.status) q = q.eq('status', opts.status);
  if (opts.liked) q = q.eq('liked', true);
  if (opts.rated) q = q.not('rating', 'is', null);
  q = opts.sort === 'rating' ? q.order('rating', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false }) : q.order('updated_at', { ascending: false });
  return ok(await q.range(opts.from ?? 0, opts.to ?? 59)) as Entry[];
};
export const allMyEntries = async () => ok(await supabase.from('entries').select('game_id,status,liked,rating').eq('user_id', await uid()).limit(5000)) as Pick<Entry, 'game_id' | 'status' | 'liked' | 'rating'>[];
export const gameStats = async (gameId: number) => ok(await supabase.rpc('game_stats', { gid: gameId })) as GameStats;
export const friendsOnGame = async (gameId: number) => {
  const me = await uid().catch(() => null);
  if (!me) return [];
  const f = ok(await supabase.from('follows').select('followee').eq('follower', me).limit(1000)) as { followee: string }[];
  if (!f.length) return [];
  return ok(await supabase.from('entries').select(`*,${P}`).eq('game_id', gameId).in('user_id', f.map((x) => x.followee)).limit(24)) as (Entry & { profile: MiniProfile })[];
};

// ------------------------------------------------------------ logs & reviews
export type LogInput = Pick<Log, 'played_on' | 'rating' | 'liked' | 'review' | 'spoilers' | 'replay' | 'platform'>;
export const createLog = async (gameId: number, input: LogInput) =>
  ok(await supabase.from('logs').insert({ game_id: gameId, ...input }).select().single()) as Log;
export const updateLog = async (id: string, input: Partial<LogInput>) =>
  ok(await supabase.from('logs').update(input).eq('id', id).select().single()) as Log;
export const deleteLog = async (id: string) => { ok(await supabase.from('logs').delete().eq('id', id)); };
export const getLog = async (id: string) => ok(await supabase.from('logs').select(LOG).eq('id', id).maybeSingle()) as Log | null;
export const gameReviews = async (gameId: number, sort: 'popular' | 'recent', from = 0, to = 9) => {
  const q = supabase.from('logs').select(LOG).eq('game_id', gameId).not('review', 'is', null);
  return ok(await (sort === 'popular' ? q.order('like_count', { ascending: false }).order('created_at', { ascending: false }) : q.order('created_at', { ascending: false })).range(from, to)) as Log[];
};
export const userLogs = async (userId: string, opts: { reviews?: boolean; from?: number; to?: number; year?: number }) => {
  let q = supabase.from('logs').select(LOG).eq('user_id', userId);
  if (opts.reviews) q = q.not('review', 'is', null);
  if (opts.year) q = q.gte('played_on', `${opts.year}-01-01`).lte('played_on', `${opts.year}-12-31`);
  return ok(await q.order(opts.reviews ? 'created_at' : 'played_on', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).range(opts.from ?? 0, opts.to ?? 49)) as Log[];
};
export const myLogsFor = async (gameId: number) => {
  const me = await uid().catch(() => null);
  if (!me) return [];
  return ok(await supabase.from('logs').select('*').eq('user_id', me).eq('game_id', gameId).order('created_at', { ascending: false })) as Log[];
};
export const popularReviews = async (days = 7, lim = 8) => {
  const rows = ok(await supabase.rpc('popular_reviews', { days, lim }).select(LOG)) as Log[];
  if (rows.length >= Math.min(lim, 3) || days > 365) return rows;
  return ok(await supabase.rpc('popular_reviews', { days: 3650, lim }).select(LOG)) as Log[];
};
export const recentReviews = async (lim = 12) =>
  ok(await supabase.from('logs').select(LOG).not('review', 'is', null).order('created_at', { ascending: false }).limit(lim)) as Log[];
export const feed = async (before?: string) =>
  ok(await supabase.rpc('feed', { cursor_ts: before ?? new Date().toISOString(), lim: 30 }).select(LOG)) as Log[];
export const communityTrending = async () => ok(await supabase.rpc('community_trending', { days: 14, lim: 24 })) as { game_id: number; plays: number }[];
export const coLiked = async () => ok(await supabase.rpc('co_liked', { lim: 40 })) as { game_id: number; score: number; because: number[] }[];

// likes on reviews
export const likedReviews = async (ids: string[]) => {
  const me = await uid().catch(() => null);
  if (!me || !ids.length) return new Set<string>();
  const rows = ok(await supabase.from('review_likes').select('log_id').eq('user_id', me).in('log_id', ids)) as { log_id: string }[];
  return new Set(rows.map((r) => r.log_id));
};
export const likeReview = async (logId: string, on: boolean) => {
  if (on) ok(await supabase.from('review_likes').insert({ log_id: logId }));
  else ok(await supabase.from('review_likes').delete().eq('log_id', logId).eq('user_id', await uid()));
};

// comments
export const comments = async (logId: string) =>
  ok(await supabase.from('comments').select(`*,${P}`).eq('log_id', logId).order('created_at').limit(500)) as Comment[];
export const addComment = async (logId: string, body: string) =>
  ok(await supabase.from('comments').insert({ log_id: logId, body }).select(`*,${P}`).single()) as Comment;
export const deleteComment = async (id: string) => { ok(await supabase.from('comments').delete().eq('id', id)); };

// ------------------------------------------------------------ lists
const LIST = `*,${P},items:list_items(game_id,position,note,${G})`;
export const getList = async (id: string) => {
  const l = ok(await supabase.from('lists').select(LIST).eq('id', id).maybeSingle()) as List | null;
  l?.items?.sort((a, b) => a.position - b.position);
  return l;
};
const previewItems = (ls: List[]) => ls.map((l) => ({ ...l, items: (l.items ?? []).sort((a, b) => a.position - b.position).slice(0, 5) }));
export const popularLists = async (lim = 12) =>
  previewItems(ok(await supabase.from('lists').select(LIST).eq('is_public', true).gt('item_count', 0).order('like_count', { ascending: false }).order('updated_at', { ascending: false }).limit(lim)) as List[]);
export const recentLists = async (lim = 12) =>
  previewItems(ok(await supabase.from('lists').select(LIST).eq('is_public', true).gt('item_count', 0).order('updated_at', { ascending: false }).limit(lim)) as List[]);
export const userLists = async (userId: string) =>
  previewItems(ok(await supabase.from('lists').select(LIST).eq('user_id', userId).order('updated_at', { ascending: false }).limit(100)) as List[]);
export const listsWithGame = async (gameId: number) => {
  const rows = ok(await supabase.from('list_items').select('list_id').eq('game_id', gameId).limit(30)) as { list_id: string }[];
  if (!rows.length) return [];
  return previewItems(ok(await supabase.from('lists').select(LIST).in('id', rows.map((r) => r.list_id)).eq('is_public', true).order('like_count', { ascending: false }).limit(6)) as List[]);
};
export const myListsBrief = async () =>
  ok(await supabase.from('lists').select('id,title,item_count,is_public').eq('user_id', await uid()).order('updated_at', { ascending: false }).limit(200)) as Pick<List, 'id' | 'title' | 'item_count' | 'is_public'>[];
export const createList = async (l: Pick<List, 'title' | 'description' | 'ranked' | 'is_public'>) =>
  ok(await supabase.from('lists').insert(l).select().single()) as List;
export const updateList = async (id: string, l: Partial<Pick<List, 'title' | 'description' | 'ranked' | 'is_public'>>) =>
  ok(await supabase.from('lists').update(l).eq('id', id).select().single()) as List;
export const deleteList = async (id: string) => { ok(await supabase.from('lists').delete().eq('id', id)); };
export const addToList = async (listId: string, gameId: number) => {
  const r = ok(await supabase.from('list_items').select('position').eq('list_id', listId).order('position', { ascending: false }).limit(1)) as { position: number }[];
  ok(await supabase.from('list_items').insert({ list_id: listId, game_id: gameId, position: (r[0]?.position ?? -1) + 1 }));
};
export const saveListItems = async (listId: string, items: { game_id: number; note: string | null }[], removed: number[]) => {
  if (removed.length) ok(await supabase.from('list_items').delete().eq('list_id', listId).in('game_id', removed));
  const current = ok(await supabase.from('list_items').select('game_id').eq('list_id', listId)) as { game_id: number }[];
  const have = new Set(current.map((c) => c.game_id));
  const fresh = items.map((it, i) => ({ list_id: listId, game_id: it.game_id, position: i, note: it.note || null })).filter((x) => !have.has(x.game_id));
  if (fresh.length) ok(await supabase.from('list_items').insert(fresh));
  await Promise.all(items.map((it, i) => have.has(it.game_id)
    ? supabase.from('list_items').update({ position: i, note: it.note || null }).eq('list_id', listId).eq('game_id', it.game_id).then(ok)
    : null));
};
export const listLiked = async (listId: string) => {
  const me = await uid().catch(() => null);
  if (!me) return false;
  return !!ok(await supabase.from('list_likes').select('list_id').eq('user_id', me).eq('list_id', listId).maybeSingle());
};
export const likeList = async (listId: string, on: boolean) => {
  if (on) ok(await supabase.from('list_likes').insert({ list_id: listId }));
  else ok(await supabase.from('list_likes').delete().eq('list_id', listId).eq('user_id', await uid()));
};

// ------------------------------------------------------------ follows
export const isFollowing = async (id: string) => {
  const me = await uid().catch(() => null);
  if (!me) return false;
  return !!ok(await supabase.from('follows').select('followee').eq('follower', me).eq('followee', id).maybeSingle());
};
export const follow = async (id: string, on: boolean) => {
  if (on) ok(await supabase.from('follows').insert({ followee: id }));
  else ok(await supabase.from('follows').delete().eq('follower', await uid()).eq('followee', id));
};
export const followers = async (id: string) =>
  (ok(await supabase.from('follows').select('p:profiles!follows_follower_fkey(id,username,display_name,avatar_url)').eq('followee', id).order('created_at', { ascending: false }).limit(200)) as unknown as { p: MiniProfile }[]).map((r) => r.p);
export const following = async (id: string) =>
  (ok(await supabase.from('follows').select('p:profiles!follows_followee_fkey(id,username,display_name,avatar_url)').eq('follower', id).order('created_at', { ascending: false }).limit(200)) as unknown as { p: MiniProfile }[]).map((r) => r.p);

// ------------------------------------------------------------ reports
export const report = async (kind: 'review' | 'comment' | 'list' | 'profile', target: string, reason: string) => {
  ok(await supabase.from('reports').insert({ kind, target, reason }));
};

// ------------------------------------------------------------ export
export async function exportMyData() {
  const me = await uid();
  const [profile, entries, logs, lists, follows] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', me).single().then(ok),
    supabase.from('entries').select(`*,${G}`).eq('user_id', me).limit(10000).then(ok),
    supabase.from('logs').select(`*,${G}`).eq('user_id', me).limit(10000).then(ok),
    supabase.from('lists').select(`*,items:list_items(game_id,position,note,${G})`).eq('user_id', me).then(ok),
    supabase.from('follows').select('followee,created_at').eq('follower', me).then(ok),
  ]);
  return { exported_at: new Date().toISOString(), profile, entries, logs, lists, follows };
}

// Library import (Steam). Existing entries are left alone; returns how many games were added.
export const importEntries = async (items: { game_id: number; status: Status }[]) =>
  ok(await supabase.rpc('import_entries', { items, source: 'steam' })) as number;
export const unlinkSteam = async () => { ok(await supabase.rpc('unlink_steam')); };
