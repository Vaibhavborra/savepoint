import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { igdb, img, logo, card } from '../lib/igdb';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { communityTrending, feed, popularLists, popularReviews } from '../lib/db';
import { logoIsTransparent, useCoverTint, usePageTint } from '../lib/color';
import type { Game } from '../lib/types';
import { Shelf, Poster, useEntry, useEntryMutation, useRequireAuth } from '../components/game';
import { ListCard, ReviewList } from '../components/cards';
import { Cover, Stars, useTitle } from '../components/ui';
import { Icon } from '../components/Icon';
import { useRecommendations } from './ForYou';

type Featured = { game: Game; art: string; logo: string | null; genres: string[]; platforms: string[]; developer: string | null };
type CalGame = Game & { platforms?: { abbreviation?: string }[] };
type HomeData = { trending: Game[]; top: Game[]; upcoming: Game[]; calendar?: CalGame[]; featured?: Featured[] };

export const useHome = () => useQuery({ queryKey: ['home', 2], queryFn: () => igdb<HomeData>('home', { v: 2 }), staleTime: 30 * 60_000 });

const DWELL = 8000;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function ShelfSkeleton({ ranked }: { ranked?: boolean }) {
  return <div className={`shelf${ranked ? ' ranked' : ''}`}>{Array.from({ length: ranked ? 6 : 7 }, (_, i) => <div key={i} className="skel" style={{ aspectRatio: '264/374' }} />)}</div>;
}

function Section({ title, sub, to, more = 'See all', children }: { title: string; sub?: string; to?: string; more?: string; children: React.ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
        {to && <Link to={to}>{more}</Link>}
      </div>
      {children}
    </section>
  );
}

const releaseLabel = (t?: number) => {
  if (!t) return null;
  const d = new Date(t * 1000);
  const days = Math.round((Date.now() - d.getTime()) / 86_400_000);
  if (days < 0) return `Out ${d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`;
  if (days === 0) return 'Out today';
  if (days < 7) return `Out ${days === 1 ? 'yesterday' : `${days} days ago`}`;
  return `Released ${d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`;
};

function BacklogButton({ game }: { game: Game }) {
  const { data: e } = useEntry(game.id);
  const m = useEntryMutation(game.id);
  const guard = useRequireAuth();
  const toast = useToast();
  const on = e?.status === 'backlog';
  return (
    <button className="btn glass" aria-pressed={on} onClick={() => guard(() => {
      m.mutate({ status: on ? null : 'backlog' });
      toast(on ? 'Removed from backlog' : `Added ${game.name} to your backlog`);
    })}>
      <Icon name={on ? 'check' : 'backlog'} />{on ? 'In backlog' : 'Add to backlog'}
    </button>
  );
}

// The opening: key art from the newest games people are playing, the game's own logo, and a picker.
function Showcase({ items, pitch }: { items: Featured[]; pitch: boolean }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [loaded, setLoaded] = useState<Record<number, boolean>>({});
  const timer = useRef<number>(0);
  const cur = items[i];
  usePageTint(useCoverTint(cur?.game.cover?.image_id));

  useEffect(() => {
    if (paused || items.length < 2 || reducedMotion()) return;
    timer.current = window.setTimeout(() => setI((n) => (n + 1) % items.length), DWELL);
    return () => window.clearTimeout(timer.current);
  }, [i, paused, items.length]);

  useEffect(() => {
    const h = () => setPaused(document.hidden);
    document.addEventListener('visibilitychange', h);
    return () => document.removeEventListener('visibilitychange', h);
  }, []);

  if (!cur) return null;
  const meta = [releaseLabel(cur.game.first_release_date), cur.platforms.length ? cur.platforms.join(', ') : null].filter(Boolean);

  return (
    <section
      className={`showcase${pitch ? '' : ' compact'}${paused ? ' paused' : ''}`}
      style={{ ['--dwell' as string]: `${DWELL}ms` }}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      aria-roledescription="carousel" aria-label="New and trending games"
    >
      {items.map((f, n) => {
        // Only mount the current slide and its neighbours, so we never download all the art at once.
        const near = n === i || n === (i + 1) % items.length || loaded[n];
        return (
          <div key={f.game.id} className={`showcase-slide${n === i && loaded[n] ? ' on' : ''}`} aria-hidden={n !== i}>
            {near && <img src={img(f.art, '1080p')!} alt="" onLoad={() => setLoaded((l) => ({ ...l, [n]: true }))} fetchPriority={n === 0 ? 'high' : 'low'} />}
          </div>
        );
      })}
      <div className="showcase-inner">
        <div className="wrap showcase-grid">
          {pitch && (
            <div className="pitch">
              <h1 className="display">Save your progress.</h1>
              <p>Keep a diary of every game you play. Rate it, review it, pin your top four and find what to play next. Every game is here, from blockbusters to one-person projects.</p>
              <div className="cta">
                <Link to="/signup" className="btn primary lg">Create a free account</Link>
                <Link to="/games" className="btn glass lg">Browse games</Link>
              </div>
            </div>
          )}
          <div className="feature" aria-live="polite">
            <Link to={`/game/${cur.game.slug}`} className="feature-logo" aria-label={cur.game.name}>
              <FeatureMark f={cur} />
            </Link>
            <div className="feature-meta">
              {cur.developer && <>By <b>{cur.developer}</b>. </>}{meta.join('. ')}
            </div>
            <div className="feature-actions">
              <Link to={`/game/${cur.game.slug}`} className="btn primary">View game</Link>
              <BacklogButton game={cur.game} />
            </div>
            {items.length > 1 && (
              <div className="picker" role="tablist" aria-label="Choose a featured game">
                {items.map((f, n) => (
                  <button key={f.game.id} role="tab" aria-selected={n === i} aria-label={f.game.name} className={n === i ? 'on' : ''} onClick={() => setI(n)}>
                    <Cover id={f.game.cover?.image_id ?? null} name={f.game.name} size="cover_small" />
                    <i key={`${i}-${n}`} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

// The game's own logo when it has a clean transparent one, otherwise its name set large.
function FeatureMark({ f }: { f: Featured }) {
  const url = logo(f.logo);
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    setOk(null);
    if (!url) { setOk(false); return; }
    let live = true;
    logoIsTransparent(url).then((v) => { if (live) setOk(v); });
    return () => { live = false; };
  }, [url]);
  if (ok === null) return null;
  return ok ? <img src={url!} alt={f.game.name} /> : <span className="feature-name">{f.game.name}</span>;
}

function ShowcaseSkeleton({ pitch }: { pitch: boolean }) {
  return <section className={`showcase${pitch ? '' : ' compact'}`} style={{ background: 'var(--bg-2)' }} />;
}

// Upcoming releases grouped by day, so you can see what lands when.
function Calendar({ games }: { games: CalGame[] }) {
  const days = useMemo(() => {
    const m = new Map<string, CalGame[]>();
    for (const g of games) {
      if (!g.first_release_date) continue;
      const d = new Date(g.first_release_date * 1000);
      const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      m.set(k, [...(m.get(k) ?? []), g]);
    }
    return [...m.values()];
  }, [games]);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return (
    <div className="calendar">
      {days.map((list) => {
        const d = new Date(list[0].first_release_date! * 1000);
        const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - today.getTime()) / 86_400_000);
        const when = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'long' });
        return (
          <div className="cal-day" key={d.toISOString()}>
            <div className={`cal-date${diff <= 7 ? ' soon' : ''}`}>
              <b>{d.getDate()}</b>
              <span><em>{d.toLocaleDateString(undefined, { month: 'short' })}{d.getFullYear() !== today.getFullYear() ? ` ${d.getFullYear()}` : ''}</em>{when}</span>
            </div>
            <div className="cal-games">
              {list.map((g) => (
                <div className="cal-game" key={g.id}>
                  <Poster game={card(g)} />
                  <div className="poster-title">{g.name}</div>
                  {!!g.platforms?.length && <div className="cal-plat">{g.platforms.map((p) => p.abbreviation).filter(Boolean).slice(0, 4).join(', ')}</div>}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Shows what a profile's top four looks like with real covers instead of describing it.
function TopFour({ games }: { games: Game[] }) {
  const [glow, setGlow] = useState<string | null>(null);
  const four = useMemo(() => {
    if (games.length < 4) return games;
    const start = Math.floor(Date.now() / 86_400_000) % Math.max(1, games.length - 4);
    return games.slice(start, start + 4);
  }, [games]);
  if (four.length < 4) return null;
  return (
    <section className="section topfour" style={glow ? { ['--glow' as string]: glow } : undefined}>
      <div>
        <h2>Four games that say who you are.</h2>
        <p>Pin your favourites to the top of your profile. Change them whenever your taste does.</p>
        <div className="cta"><Link to="/signup" className="btn primary lg">Make your profile</Link></div>
      </div>
      <div className="topfour-shelf">
        {four.map((g) => <Poster key={g.id} game={card(g)} quick={false} onHover={setGlow} />)}
      </div>
    </section>
  );
}

export default function Home() {
  const { session } = useAuth();
  const home = useHome();
  useTitle(null);
  const reviews = useQuery({ queryKey: ['popular-reviews', 'home'], queryFn: () => popularReviews(7, 6) });
  const lists = useQuery({ queryKey: ['popular-lists', 'home'], queryFn: () => popularLists(3) });
  const community = useQuery({ queryKey: ['community-trending'], queryFn: communityTrending });
  const d = home.data;
  const hasReviews = !!reviews.data?.length;
  const hasLists = !!lists.data?.length;

  return (
    <>
      <div className="home-glow" aria-hidden="true" />
      {d?.featured?.length ? <Showcase items={d.featured} pitch={!session} /> : home.isLoading ? <ShowcaseSkeleton pitch={!session} /> : null}
      <div className="wrap" style={{ paddingBottom: 72 }}>
        {session && <FriendsShelf />}
        {session && <RecsShelf />}

        <Section title="Trending this week" sub="New releases, ranked by how many people are playing and looking at them right now." to="/games?sort=trending">
          {d ? <Shelf games={d.trending.slice(0, 18).map(card)} ranked titles />
            : home.isError ? <p className="muted">{(home.error as Error).message}</p> : <ShelfSkeleton ranked />}
        </Section>

        {community.data && community.data.length >= 6 && <CommunityShelf ids={community.data.map((x) => x.game_id)} />}

        {!!d?.calendar?.length && (
          <Section title="Coming soon" sub="The most anticipated releases of the next six months, by date." to="/games?sort=upcoming" more="All upcoming">
            <Calendar games={d.calendar} />
          </Section>
        )}

        {(hasReviews || hasLists) && (
          <div className={hasReviews && hasLists ? 'two-col' : ''}>
            {hasReviews && (
              <Section title="Popular reviews" to="/reviews" more="More reviews">
                <ReviewList logs={reviews.data!} withGame />
              </Section>
            )}
            {hasLists && (
              <Section title="Popular lists" to="/lists" more="More lists">
                <div className="stack">{lists.data!.map((l) => <ListCard key={l.id} list={l} />)}</div>
              </Section>
            )}
          </div>
        )}

        {!session && d && <TopFour games={d.top} />}

        <Section title="The greats" sub="The highest-rated games of all time." to="/games?sort=top">
          {d ? <Shelf games={d.top.map(card)} /> : <ShelfSkeleton />}
        </Section>
      </div>
    </>
  );
}

function CommunityShelf({ ids }: { ids: number[] }) {
  const q = useQuery({ queryKey: ['games', ids.join(',')], queryFn: () => igdb<Game[]>('games', { ids }), staleTime: 600_000 });
  if (!q.data?.length) return null;
  return <Section title="Popular on Savepoint" sub="What members logged most this week."><Shelf games={q.data.map(card)} /></Section>;
}

function FriendsShelf() {
  const q = useQuery({ queryKey: ['feed', 'home'], queryFn: () => feed() });
  if (q.isLoading) return <Section title="New from friends"><ShelfSkeleton /></Section>;
  const seen = new Set<number>();
  const logs = (q.data ?? []).filter((l) => l.game && !seen.has(l.game_id) && seen.add(l.game_id)).slice(0, 14);
  if (!logs.length) {
    return (
      <Section title="New from friends">
        <div className="notice"><Icon name="users" /><span>Follow people to see what they’re playing here. <Link to="/members" style={{ textDecoration: 'underline' }}>Find members</Link></span></div>
      </Section>
    );
  }
  return (
    <Section title="New from friends" to="/activity" more="All activity">
      <div className="shelf">
        {logs.map((l) => (
          <Poster key={l.id} game={card(l.game!)} meta={<><span className="ellipsis" style={{ maxWidth: '55%' }}>{l.profile?.username}</span><Stars value={l.rating} /></>} />
        ))}
      </div>
    </Section>
  );
}

function RecsShelf() {
  const recs = useRecommendations();
  if (!recs.data?.items.length) return null;
  return <Section title="Picked for you" sub="Based on the games you’ve liked and rated highly." to="/for-you" more="More picks"><Shelf games={recs.data.items.slice(0, 14).map((x) => card(x.game))} /></Section>;
}
