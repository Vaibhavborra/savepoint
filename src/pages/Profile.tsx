import { useState } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { follow, followers, following, isFollowing, profileByUsername, profileStats, report, updateProfile, userEntries, userLists, userLogs } from '../lib/db';
import { card, type CardGame } from '../lib/igdb';
import { gamesByIds } from '../lib/queries';
import { errMsg, localDate } from '../lib/format';
import type { Entry, Log, MiniProfile, Profile as P, Status } from '../lib/types';
import { Avatar, Cover, Empty, Histogram, Modal, SkeletonGrid, Spinner, Stars, useInView, useTitle } from '../components/ui';
import { GameGrid, EntryMeta, Poster, useRequireAuth } from '../components/game';
import { ListCard, ReviewList } from '../components/cards';
import { useOverlay } from '../components/Overlays';
import { Icon } from '../components/Icon';

export function FollowButton({ id }: { id: string }) {
  const { session } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const guard = useRequireAuth();
  const q = useQuery({ queryKey: ['following', id], queryFn: () => isFollowing(id), enabled: !!session });
  const m = useMutation({
    mutationFn: (on: boolean) => follow(id, on),
    onMutate: (on) => qc.setQueryData(['following', id], on),
    onError: (e, on) => { qc.setQueryData(['following', id], !on); toast(errMsg(e), true); },
    onSettled: () => { qc.invalidateQueries({ queryKey: ['profile-stats'] }); qc.invalidateQueries({ queryKey: ['network'] }); qc.invalidateQueries({ queryKey: ['feed'] }); },
  });
  if (session?.user.id === id) return null;
  const on = !!q.data;
  return (
    <button className={`btn ${on ? 'outline' : 'primary'}`} onClick={() => guard(() => m.mutate(!on))} aria-pressed={on}>
      {on ? <><Icon name="check" />Following</> : 'Follow'}
    </button>
  );
}

function ReportButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const toast = useToast();
  const guard = useRequireAuth();
  const m = useMutation({ mutationFn: () => report('profile', id, reason.trim()), onSuccess: () => { toast('Thanks. Our team will take a look.'); setOpen(false); }, onError: (e) => toast(errMsg(e), true) });
  return (
    <>
      <button className="btn ghost icon" aria-label="Report this member" title="Report" onClick={() => guard(() => setOpen(true))}><Icon name="flag" /></button>
      {open && (
        <Modal title="Report this member" onClose={() => setOpen(false)} footer={<><button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" disabled={!reason.trim() || m.isPending} onClick={() => m.mutate()}>Send report</button></>}>
          <div className="modal-body"><textarea className="textarea" placeholder="What’s wrong with this profile?" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></div>
        </Modal>
      )}
    </>
  );
}

function Header({ p }: { p: P }) {
  const { session } = useAuth();
  const stats = useQuery({ queryKey: ['profile-stats', p.id], queryFn: () => profileStats(p.id) });
  const s = stats.data;
  const mine = session?.user.id === p.id;
  const base = `/u/${p.username}`;
  let host = '';
  try { host = p.website ? new URL(p.website).host : ''; } catch { /* ignore invalid */ }
  return (
    <div className="profile-head">
      <Avatar p={p} size={96} />
      <div style={{ minWidth: 0 }}>
        <div className="row wrapx" style={{ gap: 14 }}>
          <h1 className="profile-name">{p.display_name || p.username}</h1>
          {mine ? <Link to="/settings" className="btn outline sm">Edit profile</Link> : <><FollowButton id={p.id} /><ReportButton id={p.id} /></>}
        </div>
        <div className="row wrapx small muted" style={{ marginTop: 8, gap: '4px 16px' }}>
          <span>@{p.username}</span>
          {p.location && <span className="row" style={{ gap: 5 }}><Icon name="pin" />{p.location}</span>}
          {host && <a href={p.website!} target="_blank" rel="noopener noreferrer nofollow ugc" className="row" style={{ gap: 5 }}><Icon name="link" />{host}</a>}
          {p.steam_id && /^\d{17}$/.test(p.steam_id) && (
            <a href={`https://steamcommunity.com/profiles/${p.steam_id}`} target="_blank" rel="noopener noreferrer" className="steam-chip" title="Steam account, verified through Steam sign-in">
              <Icon name="steam" />Steam<Icon name="check" className="steam-ok" />
            </a>
          )}
          <span>Joined {new Date(p.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
        </div>
        {p.bio && <p className="dim" style={{ marginTop: 12, maxWidth: '60ch', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{p.bio}</p>}
      </div>
      <div className="profile-stats">
        <Link to={`${base}/games`}><b>{s?.games ?? '–'}</b><span>Games</span></Link>
        <Link to={`${base}/diary`}><b>{s?.this_year ?? '–'}</b><span>This year</span></Link>
        <Link to={`${base}/lists`}><b>{s?.lists ?? '–'}</b><span>Lists</span></Link>
        <Link to={`${base}/following`}><b>{s?.following ?? '–'}</b><span>Following</span></Link>
        <Link to={`${base}/followers`}><b>{s?.followers ?? '–'}</b><span>Followers</span></Link>
      </div>
    </div>
  );
}

function Favorites({ p, mine }: { p: P; mine: boolean }) {
  const { openPicker } = useOverlay();
  const { refresh } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const games = useQuery(gamesByIds(p.favorites));
  const save = useMutation({
    mutationFn: (favorites: number[]) => updateProfile({ favorites }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['profile', p.username] }); refresh(); },
    onError: (e) => toast(errMsg(e), true),
  });
  const byId = new Map((games.data ?? []).map((g) => [g.id, card(g)]));
  const slots = [0, 1, 2, 3].map((i) => p.favorites[i]);
  if (!mine && !p.favorites.length) return null;
  const pick = (i: number) => openPicker('Pin a favourite game', (g: CardGame) => {
    if (p.favorites.includes(g.id)) { toast('Already pinned'); return; }
    const next = [...p.favorites];
    next[i] = g.id;
    save.mutate(next.filter((x) => x != null));
  });
  return (
    <section>
      <div className="section-head"><h2>Favourite games</h2>{mine && <span className="tiny muted">Click a slot to change it</span>}</div>
      <div className="favorites">
        {slots.map((id, i) => {
          const g = id != null ? byId.get(id) : undefined;
          if (id != null && !g) return <div key={i} className="skel" style={{ aspectRatio: '264/374' }} />;
          if (!g) return mine ? <button key={i} className="fav-empty" onClick={() => pick(p.favorites.length)} aria-label="Add a favourite"><Icon name="plus" /></button> : <div key={i} />;
          return (
            <div key={i} className="fav-slot">
              <Poster game={g} quick={false} eager />
              {mine && <button className="fav-remove" aria-label={`Unpin ${g.name}`} onClick={() => save.mutate(p.favorites.filter((x) => x !== id))}><Icon name="x" /></button>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Overview({ p, mine }: { p: P; mine: boolean }) {
  const recent = useQuery({ queryKey: ['user-entries', p.id, 'recent'], queryFn: () => userEntries(p.id, { status: 'any-played', to: 11 }) });
  const reviews = useQuery({ queryKey: ['user-logs', p.id, 'reviews-3'], queryFn: () => userLogs(p.id, { reviews: true, to: 2 }) });
  const stats = useQuery({ queryKey: ['profile-stats', p.id], queryFn: () => profileStats(p.id) });
  const s = stats.data;
  const total = s?.hist.reduce((a, b) => a + b, 0) ?? 0;
  const avg = total ? s!.hist.reduce((a, n, i) => a + n * (i + 1), 0) / total / 2 : null;
  return (
    <div className="two-col">
      <div>
        <Favorites p={p} mine={mine} />
        <section className="section">
          <div className="section-head"><h2>Recently played</h2><Link to={`/u/${p.username}/games`}>All</Link></div>
          {recent.isLoading ? <SkeletonGrid n={6} /> : recent.data?.length ? (
            <GameGrid games={recent.data.filter((e) => e.game).slice(0, 12).map((e) => card(e.game!))} metaFor={(g) => { const e = recent.data!.find((x) => x.game_id === g.id); return e ? <EntryMeta e={e} /> : null; }} />
          ) : <Empty icon="played" title={mine ? 'Log your first game' : 'Nothing logged yet'}>{mine ? 'Search for something you’ve played and hit Played, or log it with a date.' : undefined}</Empty>}
        </section>
        <section className="section">
          <div className="section-head"><h2>Recent reviews</h2><Link to={`/u/${p.username}/reviews`}>All</Link></div>
          <ReviewList logs={reviews.data ?? []} withGame empty={<p className="muted small">No reviews yet.</p>} />
        </section>
      </div>
      <aside className="stack" style={{ gap: 32 }}>
        <div>
          <div className="section-head"><h2>Ratings</h2></div>
          {s ? <Histogram hist={s.hist} avg={avg} total={total} /> : <div className="skel" style={{ height: 64 }} />}
        </div>
        <div>
          <div className="section-head"><h2>Backlog</h2><Link to={`/u/${p.username}/backlog`}>{s ? s.backlog : ''}</Link></div>
          <BacklogPeek p={p} />
        </div>
      </aside>
    </div>
  );
}

function BacklogPeek({ p }: { p: P }) {
  const q = useQuery({ queryKey: ['user-entries', p.id, 'backlog-peek'], queryFn: () => userEntries(p.id, { status: 'backlog', to: 5 }) });
  if (!q.data?.length) return <p className="muted small">Empty for now.</p>;
  return <div className="list-stack" style={{ height: 'auto' }}>{q.data.filter((e) => e.game).map((e) => <Link key={e.game_id} to={`/game/${e.game!.slug}`} style={{ width: 70, flex: 'none', marginRight: -24 }}><Cover id={e.game!.cover_id} name={e.game!.name} size="cover_small" /></Link>)}</div>;
}

type GamesFilter = 'played' | 'playing' | 'dropped' | 'liked' | 'rated';
function EntriesTab({ p, mode }: { p: P; mode: 'games' | 'backlog' | 'likes' }) {
  const [filter, setFilter] = useState<GamesFilter>('played');
  const [sort, setSort] = useState<'recent' | 'rating'>('recent');
  const opts = mode === 'backlog' ? { status: 'backlog' as Status } : mode === 'likes' ? { liked: true } :
    filter === 'played' ? { status: 'any-played' as const } : filter === 'liked' ? { liked: true } : filter === 'rated' ? { rated: true } : { status: filter as Status };
  const PAGE = 60;
  const q = useInfiniteQuery({
    queryKey: ['user-entries', p.id, mode, filter, sort],
    queryFn: ({ pageParam }) => userEntries(p.id, { ...opts, sort, from: pageParam, to: pageParam + PAGE - 1 }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined),
  });
  const sentinel = useInView<HTMLDivElement>(() => { if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage(); }, !!q.hasNextPage);
  const rows = (q.data?.pages.flat() ?? []).filter((e) => e.game) as (Entry & { game: NonNullable<Entry['game']> })[];
  const byId = new Map(rows.map((e) => [e.game_id, e]));
  return (
    <>
      <div className="filters">
        {mode === 'games' && (
          <div className="seg">
            {(['played', 'playing', 'dropped', 'liked', 'rated'] as GamesFilter[]).map((f) => <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{f[0].toUpperCase() + f.slice(1)}</button>)}
          </div>
        )}
        <div className="seg" style={{ marginLeft: 'auto' }}>
          <button className={sort === 'recent' ? 'on' : ''} onClick={() => setSort('recent')}>Recent</button>
          <button className={sort === 'rating' ? 'on' : ''} onClick={() => setSort('rating')}>Rating</button>
        </div>
      </div>
      {q.isLoading ? <SkeletonGrid n={18} /> : rows.length ? (
        <GameGrid games={rows.map((e) => card(e.game))} metaFor={(g) => { const e = byId.get(g.id); return e ? <EntryMeta e={e} /> : null; }} />
      ) : <Empty icon={mode === 'backlog' ? 'backlog' : mode === 'likes' ? 'heart' : 'played'} title="Nothing here yet" />}
      <div ref={sentinel} />
    </>
  );
}

function Diary({ p }: { p: P }) {
  const PAGE = 50;
  const q = useInfiniteQuery({
    queryKey: ['user-logs', p.id, 'diary'],
    queryFn: ({ pageParam }) => userLogs(p.id, { from: pageParam, to: pageParam + PAGE - 1 }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined),
  });
  const sentinel = useInView<HTMLDivElement>(() => { if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage(); }, !!q.hasNextPage);
  const logs = q.data?.pages.flat() ?? [];
  const groups: { key: string; month: string; year: string; logs: Log[] }[] = [];
  for (const l of logs) {
    const d = l.played_on ? localDate(l.played_on) : null;
    const key = d ? `${d.getFullYear()}-${d.getMonth()}` : 'undated';
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push(g = { key, month: d ? d.toLocaleDateString(undefined, { month: 'short' }) : 'No date', year: d ? String(d.getFullYear()) : '', logs: [] });
    g.logs.push(l);
  }
  if (q.isLoading) return <Spinner />;
  if (!logs.length) return <Empty icon="calendar" title="The diary is empty">Diary entries appear when a game is logged with a date.</Empty>;
  return (
    <div>
      {groups.map((g) => (
        <div className="diary-month" key={g.key}>
          <div>{g.month}<small>{g.year}</small></div>
          <div className="divide">
            {g.logs.map((l) => l.game && (
              <div className="diary-row" key={l.id}>
                <span className="day">{l.played_on ? localDate(l.played_on).getDate() : ''}</span>
                <Link to={`/game/${l.game.slug}`}><Cover id={l.game.cover_id} name={l.game.name} size="cover_small" /></Link>
                <div style={{ minWidth: 0 }}>
                  <Link to={`/game/${l.game.slug}`} className="ellipsis" style={{ display: 'block', fontWeight: 600 }}>{l.game.name} <span className="muted" style={{ fontWeight: 400 }}>{l.game.year}</span></Link>
                  <div className="row tiny muted" style={{ gap: 8, marginTop: 2 }}>
                    {l.platform && <span>{l.platform}</span>}
                    {l.replay && <span className="badge"><Icon name="replay" />Replay</span>}
                  </div>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <Stars value={l.rating} />
                  {l.liked && <Icon name="heartFill" className="" />}
                  {l.review && <Link to={`/review/${l.id}`} aria-label="Read review" className="muted"><Icon name="pen" /></Link>}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      <div ref={sentinel} />
    </div>
  );
}

function Reviews({ p }: { p: P }) {
  const q = useQuery({ queryKey: ['user-logs', p.id, 'reviews'], queryFn: () => userLogs(p.id, { reviews: true, to: 99 }) });
  if (q.isLoading) return <Spinner />;
  return <ReviewList logs={q.data ?? []} withGame empty={<Empty icon="pen" title="No reviews yet" />} />;
}

function Lists({ p, mine }: { p: P; mine: boolean }) {
  const q = useQuery({ queryKey: ['user-lists', p.id], queryFn: () => userLists(p.id) });
  return (
    <>
      {mine && <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 18 }}><Link to="/lists/new" className="btn primary"><Icon name="plus" />New list</Link></div>}
      {q.isLoading ? <Spinner /> : q.data?.length ? <div className="list-grid">{q.data.map((l) => <ListCard key={l.id} list={l} />)}</div> : <Empty icon="list" title="No lists yet" />}
    </>
  );
}

function Network({ p, which }: { p: P; which: 'followers' | 'following' }) {
  const q = useQuery({ queryKey: ['network', p.id, which], queryFn: () => (which === 'followers' ? followers : following)(p.id) });
  if (q.isLoading) return <Spinner />;
  if (!q.data?.length) return <Empty icon="users" title={which === 'followers' ? 'No followers yet' : 'Not following anyone yet'} />;
  return <div className="narrow" style={{ maxWidth: 640 }}>{q.data.map((m: MiniProfile) => (
    <div className="member" key={m.id}>
      <Link to={`/u/${m.username}`}><Avatar p={m} size={44} /></Link>
      <Link to={`/u/${m.username}`} style={{ minWidth: 0 }}><div className="ellipsis" style={{ fontWeight: 600 }}>{m.display_name || m.username}</div><div className="tiny muted">@{m.username}</div></Link>
      <FollowButton id={m.id} />
    </div>
  ))}</div>;
}

const TABS = [['', 'Profile'], ['games', 'Games'], ['diary', 'Diary'], ['reviews', 'Reviews'], ['backlog', 'Backlog'], ['lists', 'Lists'], ['likes', 'Likes'], ['following', 'Following'], ['followers', 'Followers']] as const;

export default function Profile() {
  const { username = '', tab = '' } = useParams();
  const { session } = useAuth();
  const q = useQuery({ queryKey: ['profile', username], queryFn: () => profileByUsername(username) });
  const p = q.data;
  useTitle(p ? `${p.display_name || p.username}${tab ? ` · ${tab[0].toUpperCase()}${tab.slice(1)}` : ''}` : null);
  if (q.isLoading) return <Spinner />;
  if (!p) return <div className="wrap page"><Empty icon="user" title="Member not found">There’s no one called @{username} here.</Empty></div>;
  const mine = session?.user.id === p.id;
  const base = `/u/${p.username}`;
  return (
    <div className="wrap" style={{ paddingBottom: 96 }}>
      <Header p={p} />
      <nav className="tabs" aria-label="Profile sections">
        {TABS.map(([k, l]) => <NavLink key={k} to={k ? `${base}/${k}` : base} end>{l}</NavLink>)}
      </nav>
      {tab === '' && <Overview p={p} mine={mine} />}
      {tab === 'games' && <EntriesTab key="g" p={p} mode="games" />}
      {tab === 'backlog' && <EntriesTab key="b" p={p} mode="backlog" />}
      {tab === 'likes' && <EntriesTab key="l" p={p} mode="likes" />}
      {tab === 'diary' && <Diary p={p} />}
      {tab === 'reviews' && <Reviews p={p} />}
      {tab === 'lists' && <Lists p={p} mine={mine} />}
      {(tab === 'followers' || tab === 'following') && <Network key={tab} p={p} which={tab} />}
      {!TABS.some(([k]) => k === tab) && <Empty title="Nothing here" />}
    </div>
  );
}
