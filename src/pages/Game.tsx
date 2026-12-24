import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { gameQuery } from '../lib/queries';
import { img, card, year } from '../lib/igdb';
import { friendsOnGame, gameReviews, gameStats, listsWithGame, myLogsFor } from '../lib/db';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { localDate, plural } from '../lib/format';
import type { Game as G, GameStats, Status } from '../lib/types';
import { Cover, Empty, Histogram, Avatar, RatingInput, Spinner, Stars, useTitle } from '../components/ui';
import { Shelf, useEntry, useEntryMutation, useRequireAuth } from '../components/game';
import { ListCard, ReviewList } from '../components/cards';
import { useOverlay, type LogTarget } from '../components/Overlays';
import { Icon } from '../components/Icon';
import { useCoverTint, usePageTint } from '../lib/color';

function Backdrop({ g }: { g: G }) {
  const [ready, setReady] = useState(false);
  // Clean key art first (no baked-in logo or text), then a real screenshot, then any other art.
  const id = g.artworks?.find((a) => a.artwork_type === 2)?.image_id ?? g.screenshots?.[0]?.image_id ?? g.artworks?.[0]?.image_id;
  if (!id) return <div className="backdrop none" />;
  return (
    <div className="backdrop">
      <img src={img(id, '1080p')!} alt="" className={ready ? 'ready' : ''} onLoad={() => setReady(true)} />
    </div>
  );
}

// How the game is rated around the web (via IGDB) next to how Playlogue members rate it.
function Scores({ g, s }: { g: G; s?: GameStats }) {
  const fmt = (n: number) => n.toLocaleString();
  const critics = g.aggregated_rating_count ? Math.round(g.aggregated_rating ?? 0) : null;
  const players = g.rating_count ? (g.rating ?? 0) / 20 : null;
  const ours = s && s.ratings > 0 && s.avg != null ? Number(s.avg) : null;
  return (
    <dl className="scores">
      <div title="Average of professional critic reviews, out of 100. Collected by IGDB.">
        <dt>Critics</dt>
        <dd><b className={critics == null ? 'na' : ''}>{critics ?? 'N/A'}</b>{critics != null && <i>/100</i>}</dd>
        <small>{critics != null ? `${fmt(g.aggregated_rating_count!)} ${g.aggregated_rating_count === 1 ? 'review' : 'reviews'}` : 'No critic reviews'}</small>
      </div>
      <div title="Average player rating on IGDB, shown out of 5.">
        <dt>Players</dt>
        <dd><b className={players == null ? 'na' : ''}>{players != null ? players.toFixed(1) : 'N/A'}</b>{players != null && <Icon name="star" className="score-star" />}</dd>
        <small>{players != null ? `${fmt(g.rating_count!)} on IGDB` : 'No player ratings'}</small>
      </div>
      <div className="ours" title="Average rating from Playlogue members, out of 5.">
        <dt>Playlogue</dt>
        <dd><b className={ours == null ? 'na' : ''}>{ours != null ? ours.toFixed(1) : 'N/A'}</b>{ours != null && <Icon name="star" className="score-star" />}</dd>
        <small>{ours != null ? `${fmt(s!.ratings)} ${s!.ratings === 1 ? 'rating' : 'ratings'}` : 'Not rated yet'}</small>
      </div>
      <div title="Times members have logged this game in their diary.">
        <dt>Logs</dt>
        <dd><b>{fmt(s?.logs ?? 0)}</b></dd>
        <small>{s?.reviews ? `${fmt(s.reviews)} ${s.reviews === 1 ? 'review' : 'reviews'}` : 'No reviews yet'}</small>
      </div>
    </dl>
  );
}

function ActionPanel({ g }: { g: G }) {
  const { session } = useAuth();
  const { data: e } = useEntry(g.id);
  const m = useEntryMutation(g.id);
  const guard = useRequireAuth();
  const toast = useToast();
  const { openLog, openAddToList } = useOverlay();
  const status = e?.status ?? null;
  const target: LogTarget = { ...card(g), platforms: g.platforms?.map((p) => p.name) };
  const setStatus = (s: Status) => guard(() => m.mutate({ status: status === s ? null : s }));
  const actions: [Status | 'liked', string, string][] = [
    ['played', status === 'played' ? 'Played' : 'Play', 'played'],
    ['playing', 'Playing', 'playing'],
    ['backlog', 'Backlog', 'backlog'],
    ['liked', e?.liked ? 'Liked' : 'Like', e?.liked ? 'heartFill' : 'heart'],
  ];
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: g.name, url });
      else { await navigator.clipboard.writeText(url); toast('Link copied'); }
    } catch { /* user cancelled */ }
  };
  return (
    <div className="action-panel">
      <div className="action-row">
        {actions.map(([k, label, icon]) => {
          const on = k === 'liked' ? !!e?.liked : status === k;
          return (
            <button key={k} className={`action ${k}${on ? ' on' : ''}`} aria-pressed={on}
              onClick={() => k === 'liked' ? guard(() => m.mutate({ liked: !e?.liked })) : setStatus(k)}>
              <Icon name={icon} />{label}
            </button>
          );
        })}
      </div>
      <div className="action-rate">
        <span className="label">{e?.rating ? 'Your rating' : session ? 'Rate' : 'Sign in to rate'}</span>
        <RatingInput size="lg" value={e?.rating ?? null} onChange={(v) => guard(() => m.mutate({ rating: v, ...(v && !status ? { status: 'played' as Status } : {}) }))} />
      </div>
      <div className="action-list">
        <button onClick={() => guard(() => openLog(target))}>Log or review</button>
        <button onClick={() => guard(() => openAddToList(card(g)))}>Add to a list</button>
        {status !== 'dropped'
          ? <button onClick={() => guard(() => m.mutate({ status: 'dropped' }))}>Mark as dropped</button>
          : <button onClick={() => guard(() => m.mutate({ status: null }))}>Remove dropped</button>}
        <button onClick={share}>Share</button>
      </div>
    </div>
  );
}

function MyLogs({ g }: { g: G }) {
  const { session } = useAuth();
  const { openLog } = useOverlay();
  const q = useQuery({ queryKey: ['my-logs', g.id], queryFn: () => myLogsFor(g.id), enabled: !!session });
  if (!q.data?.length) return null;
  return (
    <div className="panel" style={{ padding: '6px 16px', marginTop: 16 }}>
      <div className="tiny muted" style={{ padding: '10px 0 4px' }}>Your diary</div>
      {q.data.map((l) => (
        <button key={l.id} className="row" style={{ width: '100%', padding: '9px 0', border: 0, background: 'none', textAlign: 'left', borderTop: '1px solid var(--line)' }}
          onClick={() => openLog({ ...card(g), platforms: g.platforms?.map((p) => p.name) }, l)}>
          <Icon name={l.replay ? 'replay' : 'calendar'} className="muted" />
          <span className="grow small">{l.played_on ? localDate(l.played_on).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date'}</span>
          <Stars value={l.rating} />
          {l.review && <Icon name="pen" className="muted" />}
        </button>
      ))}
    </div>
  );
}

function Friends({ g }: { g: G }) {
  const { session } = useAuth();
  const q = useQuery({ queryKey: ['friends-on', g.id], queryFn: () => friendsOnGame(g.id), enabled: !!session });
  if (!q.data?.length) return null;
  return (
    <section style={{ marginTop: 40 }}>
      <div className="section-head"><h2>Friends</h2></div>
      <div className="row wrapx" style={{ gap: 14 }}>
        {q.data.map((e) => (
          <Link key={e.user_id} to={`/u/${e.profile.username}`} style={{ display: 'grid', justifyItems: 'center', gap: 4, width: 64 }} title={e.profile.display_name || e.profile.username}>
            <Avatar p={e.profile} size={44} />
            <Stars value={e.rating} />
            {!e.rating && e.status && <span className="tiny muted">{e.status}</span>}
          </Link>
        ))}
      </div>
    </section>
  );
}

function Reviews({ g }: { g: G }) {
  const [sort, setSort] = useState<'popular' | 'recent'>('popular');
  const [n, setN] = useState(10);
  const q = useQuery({ queryKey: ['reviews', g.id, sort, n], queryFn: () => gameReviews(g.id, sort, 0, n - 1), placeholderData: (p) => p });
  const { openLog } = useOverlay();
  const guard = useRequireAuth();
  return (
    <section style={{ marginTop: 40 }}>
      <div className="section-head">
        <h2>Reviews</h2>
        <div className="seg">
          <button className={sort === 'popular' ? 'on' : ''} onClick={() => setSort('popular')}>Popular</button>
          <button className={sort === 'recent' ? 'on' : ''} onClick={() => setSort('recent')}>Recent</button>
        </div>
      </div>
      {q.isLoading ? <div className="skel" style={{ height: 160 }} /> : (
        <ReviewList logs={q.data ?? []} empty={
          <Empty icon="pen" title="No reviews yet">
            Be the first to say what you think. <button className="btn sm primary" style={{ marginTop: 10, display: 'flex', marginInline: 'auto' }}
              onClick={() => guard(() => openLog({ ...card(g), platforms: g.platforms?.map((p) => p.name) }))}>Write a review</button>
          </Empty>
        } />
      )}
      {q.data && q.data.length >= n && <button className="btn outline block" style={{ marginTop: 16 }} onClick={() => setN(n + 20)}>More reviews</button>}
    </section>
  );
}

function Media({ g }: { g: G }) {
  const [open, setOpen] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const video = g.videos?.find((v) => /trailer/i.test(v.name ?? '')) ?? g.videos?.[0];
  const shots = [...(g.screenshots ?? []), ...(g.artworks ?? [])].slice(0, 12);
  if (!video && !shots.length) return null;
  return (
    <section style={{ marginTop: 40 }}>
      <div className="section-head"><h2>Media</h2></div>
      {video && /^[\w-]{6,20}$/.test(video.video_id) && (
        <div className="video" style={{ marginBottom: 12 }}>
          {playing ? (
            <iframe src={`https://www.youtube-nocookie.com/embed/${video.video_id}?autoplay=1`} title={video.name ?? 'Trailer'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
          ) : (
            // Nothing is loaded from YouTube until the visitor asks for it.
            <button className="video-facade" onClick={() => setPlaying(true)} aria-label={`Play ${video.name ?? 'trailer'} (loads YouTube)`}>
              {shots[0] && <img src={img(shots[0].image_id, 'screenshot_big')!} alt="" loading="lazy" />}
              <span className="video-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg></span>
              <span className="video-note">Plays from YouTube</span>
            </button>
          )}
        </div>
      )}
      <div className="shots">
        {shots.map((s) => (
          <button key={s.image_id} onClick={() => setOpen(s.image_id)} aria-label="Open screenshot"><img src={img(s.image_id, 'screenshot_med')!} alt="" loading="lazy" /></button>
        ))}
      </div>
      {open && (
        <div className="lightbox" onClick={() => setOpen(null)} role="dialog" aria-label="Screenshot">
          <img src={img(open, '1080p')!} alt="" />
        </div>
      )}
    </section>
  );
}

function Details({ g }: { g: G }) {
  const devs = g.involved_companies?.filter((c) => c.developer).map((c) => c.company.name) ?? [];
  const pubs = g.involved_companies?.filter((c) => c.publisher).map((c) => c.company.name) ?? [];
  const rows: [string, React.ReactNode][] = [
    ['Released', g.first_release_date ? new Date(g.first_release_date * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : 'To be announced'],
    ['Developer', devs.join(', ')],
    ['Publisher', pubs.join(', ')],
    ['Platforms', g.platforms?.map((p) => <Link key={p.id} to={`/games?platform=${p.id}&sort=top`}>{p.name}</Link>).reduce<React.ReactNode[]>((a, x, i) => i ? [...a, ', ', x] : [x], [])],
    ['Genres', g.genres?.map((x) => <Link key={x.id} to={`/games?genre=${x.id}&sort=top`}>{x.name}</Link>).reduce<React.ReactNode[]>((a, x, i) => i ? [...a, ', ', x] : [x], [])],
    ['Themes', g.themes?.map((x) => x.name).join(', ')],
    ['Modes', g.game_modes?.map((x) => x.name).join(', ')],
    ['Perspective', g.player_perspectives?.map((x) => x.name).join(', ')],
    ['Series', [...(g.franchises ?? []), ...(g.collections ?? [])].map((x) => x.name).filter((v, i, a) => a.indexOf(v) === i).join(', ')],
    ['Also known as', g.alternative_names?.slice(0, 4).map((x) => x.name).join(', ')],
    ['Critics', g.aggregated_rating ? `${Math.round(g.aggregated_rating)} / 100 from ${plural(g.aggregated_rating_count ?? 0, 'review')}` : null],
  ];
  return (
    <dl className="facts">
      {rows.filter(([, v]) => v && (!Array.isArray(v) || v.length)).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

export default function Game() {
  const { slug = '' } = useParams();
  const q = useQuery(gameQuery(slug));
  const g = q.data;
  useTitle(g ? `${g.name}${year(g) ? ` (${year(g)})` : ''}` : null);
  const stats = useQuery({ queryKey: ['stats', g?.id], queryFn: () => gameStats(g!.id), enabled: !!g });
  const lists = useQuery({ queryKey: ['lists-with', g?.id], queryFn: () => listsWithGame(g!.id), enabled: !!g });
  const [tab, setTab] = useState<'about' | 'details'>('about');
  const [more, setMore] = useState(false);
  usePageTint(useCoverTint(g?.cover?.image_id));

  if (q.isLoading) return <Spinner />;
  if (q.isError) return <div className="wrap page"><Empty icon="alert" title="Couldn’t load this game">{(q.error as Error).message}</Empty></div>;
  if (!g) return <div className="wrap page"><Empty title="Game not found">We couldn’t find that game. Try searching for it instead.</Empty></div>;

  const devs = g.involved_companies?.filter((c) => c.developer).map((c) => c.company.name) ?? [];
  const y = year(g);
  const s = stats.data;
  const summary = g.summary ?? '';
  const long = summary.length > 600;

  return (
    <>
      <div className="game-ambient" aria-hidden="true" />
      <Backdrop g={g} />
      <div className="wrap" style={{ paddingBottom: 96 }}>
        <div className="game-layout">
          <div className="game-cover">
            <Cover id={g.cover?.image_id ?? null} name={g.name} eager />
            {s && (
              <div className="game-stats" style={{ justifyContent: 'center' }}>
                <span className="stat-pill" title="Members who played"><Icon name="played" />{s.played.toLocaleString()}</span>
                <span className="stat-pill" title="Appears in lists"><Icon name="list" />{s.lists.toLocaleString()}</span>
                <span className="stat-pill" title="Likes"><Icon name="heart" />{s.likes.toLocaleString()}</span>
              </div>
            )}
          </div>
          <div className="game-main">
            <div className="game-head">
              <h1 className="game-title">{g.name}</h1>
              <div className="game-sub">
                {y && <Link to={`/games?year=${y}&sort=top`}>{y}</Link>}
                {devs.length > 0 && <span>by {devs.slice(0, 2).join(' and ')}</span>}
                {g.parent_game && <span>Edition of <Link to={`/game/${g.parent_game.slug}`}>{g.parent_game.name}</Link></span>}
              </div>
              {g.genres && (
                <div className="row wrapx" style={{ gap: 6, marginTop: 16 }}>
                  {g.genres.slice(0, 4).map((x) => <Link key={x.id} className="chip" to={`/games?genre=${x.id}&sort=top`}>{x.name}</Link>)}
                </div>
              )}
            </div>
            <div className="game-body">
              <Scores g={g} s={s} />
              <div className="hide-desktop" style={{ marginTop: 28 }}><ActionPanel g={g} /><MyLogs g={g} /></div>
              <div className="tabs" style={{ marginTop: 28, marginBottom: 20 }}>
                <button className={tab === 'about' ? 'active' : ''} onClick={() => setTab('about')}>About</button>
                <button className={tab === 'details' ? 'active' : ''} onClick={() => setTab('details')}>Details</button>
              </div>
              {tab === 'about' ? (
                <div>
                  {summary ? (
                    <>
                      <p className="prose serif" style={long && !more ? { display: '-webkit-box', WebkitLineClamp: 6, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : undefined}>{summary}</p>
                      {long && <button className="btn ghost sm" style={{ marginTop: 8, paddingInline: 0 }} onClick={() => setMore(!more)}>{more ? 'Show less' : 'Read more'}</button>}
                    </>
                  ) : <p className="muted">No description yet.</p>}
                  {g.storyline && more && <p className="prose" style={{ marginTop: 16 }}>{g.storyline}</p>}
                </div>
              ) : <Details g={g} />}


              {s && s.ratings > 0 && (
                <section style={{ marginTop: 40 }}>
                  <div className="section-head"><h2>Ratings</h2><span className="tiny muted">{plural(s.played, 'member')} played · {plural(s.backlog, 'backlog')}</span></div>
                  <Histogram hist={s.hist} avg={s.avg} total={s.ratings} />
                </section>
              )}
              <Friends g={g} />
              <Reviews g={g} />
              <Media g={g} />
              {lists.data && lists.data.length > 0 && (
                <section style={{ marginTop: 40 }}>
                  <div className="section-head"><h2>In lists</h2></div>
                  <div className="list-grid">{lists.data.map((l) => <ListCard key={l.id} list={l} />)}</div>
                </section>
              )}
            </div>
          </div>
          <div className="action-col show-desktop">
            <ActionPanel g={g} />
            <MyLogs g={g} />
          </div>
        </div>
        {g.similar_games && g.similar_games.length > 0 && (
          <section className="section">
            <div className="section-head"><h2>Similar games</h2></div>
            <Shelf games={g.similar_games.map(card)} />
          </section>
        )}
      </div>
    </>
  );
}
