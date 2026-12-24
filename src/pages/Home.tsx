import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { igdb, img, card } from '../lib/igdb';
import { useAuth } from '../lib/auth';
import { communityTrending, feed, popularLists, popularReviews } from '../lib/db';
import { name } from '../lib/format';
import type { Game } from '../lib/types';
import { Shelf, Poster } from '../components/game';
import { ListCard, ReviewList } from '../components/cards';
import { Stars, useTitle } from '../components/ui';
import { Icon } from '../components/Icon';
import { useRecommendations } from './ForYou';

type HomeData = { trending: Game[]; top: Game[]; upcoming: Game[]; recent: Game[]; art: { image_id: string; game: { name: string; slug: string } }[] };

export const useHome = () => useQuery({ queryKey: ['home'], queryFn: () => igdb<HomeData>('home'), staleTime: 30 * 60_000 });

function ShelfSkeleton() {
  return <div className="shelf">{Array.from({ length: 7 }, (_, i) => <div key={i} className="skel" style={{ aspectRatio: '264/374' }} />)}</div>;
}

function Section({ title, to, children }: { title: string; to?: string; children: React.ReactNode }) {
  return (
    <section className="section">
      <div className="section-head"><h2>{title}</h2>{to && <Link to={to}>See all</Link>}</div>
      {children}
    </section>
  );
}

function Hero({ data }: { data?: HomeData }) {
  const [ready, setReady] = useState(false);
  const art = data?.art?.[new Date().getDate() % Math.max(1, data.art.length)];
  return (
    <section className="hero">
      <div className="hero-art">
        {art && <img src={img(art.image_id, '1080p')!} alt="" className={ready ? 'ready' : ''} onLoad={() => setReady(true)} />}
      </div>
      <div className="wrap">
        <h1 className="display">Every game you’ve played, kept in one place.</h1>
        <p className="lede">Log what you play, rate and review it, keep a backlog, build lists and pin your top four. Savepoint covers every game, from the giants to the one-person curiosities.</p>
        <div className="cta">
          <Link to="/signup" className="btn primary lg">Create a free account</Link>
          <Link to="/games" className="btn outline lg">Browse games</Link>
        </div>
      </div>
      {art && <div className="hero-credit">Art from <Link to={`/game/${art.game.slug}`}>{art.game.name}</Link></div>}
    </section>
  );
}

const FEATURES = [
  { icon: 'played', title: 'Keep a diary', text: 'Log each playthrough with the date, platform and whether it was a replay.' },
  { icon: 'star', title: 'Rate and review', text: 'Half-star ratings and reviews with spoiler protection. Like and reply to others.' },
  { icon: 'backlog', title: 'Tame the backlog', text: 'Save what you want to play next and see it all in one place.' },
  { icon: 'list', title: 'Make lists', text: 'Ranked or unranked collections on any theme, public or private.' },
  { icon: 'pin', title: 'Pin your top four', text: 'Four games that say who you are, front and centre on your profile.' },
  { icon: 'spark', title: 'Find your next favourite', text: 'Recommendations built from what you love and what similar players love.' },
];

export default function Home() {
  const { session, profile } = useAuth();
  const home = useHome();
  useTitle(null);
  const reviews = useQuery({ queryKey: ['popular-reviews', 'home'], queryFn: () => popularReviews(7, 6) });
  const lists = useQuery({ queryKey: ['popular-lists', 'home'], queryFn: () => popularLists(3) });
  const community = useQuery({ queryKey: ['community-trending'], queryFn: communityTrending });

  return (
    <>
      {!session && <Hero data={home.data} />}
      <div className="wrap" style={{ paddingBottom: 96 }}>
        {session && profile && (
          <div className="welcome">
            <h1 className="h1">Welcome back, {name(profile)}.</h1>
            <p className="dim" style={{ marginTop: 8 }}>Here’s what your friends have been playing.</p>
          </div>
        )}
        {session && <FriendsShelf />}
        {session && <RecsShelf />}

        <Section title="Trending this week" to="/games?sort=trending">
          {home.data ? <Shelf games={home.data.trending.map(card)} /> : home.isError ? <p className="muted">{(home.error as Error).message}</p> : <ShelfSkeleton />}
        </Section>

        {!session && (
          <section className="section">
            <div className="features">
              {FEATURES.map((f) => (
                <div className="feature" key={f.title}><Icon name={f.icon} /><h3>{f.title}</h3><p>{f.text}</p></div>
              ))}
            </div>
          </section>
        )}

        {community.data && community.data.length >= 6 && <CommunityShelf ids={community.data.map((x) => x.game_id)} />}

        <Section title="New and notable" to="/games?sort=new">
          {home.data ? <Shelf games={home.data.recent.map(card)} /> : <ShelfSkeleton />}
        </Section>

        <div className="two-col section" style={{ marginTop: 56 }}>
          <div>
            <div className="section-head"><h2>Popular reviews</h2><Link to="/reviews">More</Link></div>
            {reviews.isLoading ? <div className="skel" style={{ height: 200 }} /> :
              <ReviewList logs={reviews.data ?? []} withGame empty={<p className="muted">No reviews yet. Yours could be the first.</p>} />}
          </div>
          <aside>
            <div className="section-head"><h2>Popular lists</h2><Link to="/lists">More</Link></div>
            <div className="stack">
              {lists.data?.map((l) => <ListCard key={l.id} list={l} />)}
              {lists.data?.length === 0 && <p className="muted small">No lists yet. <Link to="/lists/new" style={{ textDecoration: 'underline' }}>Start one</Link>.</p>}
            </div>
          </aside>
        </div>

        <Section title="Most anticipated" to="/games?sort=upcoming">
          {home.data ? <Shelf games={home.data.upcoming.map(card)} /> : <ShelfSkeleton />}
        </Section>

        <Section title="Highest rated of all time" to="/games?sort=top">
          {home.data ? <Shelf games={home.data.top.map(card)} /> : <ShelfSkeleton />}
        </Section>

        {!session && (
          <section className="section panel" style={{ padding: 'clamp(28px,5vw,56px)', textAlign: 'center', display: 'grid', justifyItems: 'center', gap: 14 }}>
            <h2 className="h1" style={{ maxWidth: '20ch' }}>Start your game diary today.</h2>
            <p className="dim">Free, no ads, and your data is yours to export or delete at any time.</p>
            <Link to="/signup" className="btn primary lg" style={{ marginTop: 8 }}>Create a free account</Link>
          </section>
        )}
      </div>
    </>
  );
}

function CommunityShelf({ ids }: { ids: number[] }) {
  const q = useQuery({ queryKey: ['games', ids.join(',')], queryFn: () => igdb<Game[]>('games', { ids }), staleTime: 600_000 });
  if (!q.data?.length) return null;
  return <Section title="Popular with members"><Shelf games={q.data.map(card)} /></Section>;
}

function FriendsShelf() {
  const q = useQuery({ queryKey: ['feed', 'home'], queryFn: () => feed() });
  if (q.isLoading) return <Section title="New from friends"><ShelfSkeleton /></Section>;
  const seen = new Set<number>();
  const logs = (q.data ?? []).filter((l) => l.game && !seen.has(l.game_id) && seen.add(l.game_id)).slice(0, 14);
  if (!logs.length) {
    return (
      <Section title="New from friends">
        <div className="notice"><Icon name="users" /><span>Follow people to see what they’re playing here. <Link to="/members" style={{ textDecoration: 'underline' }}>Find members</Link>.</span></div>
      </Section>
    );
  }
  return (
    <Section title="New from friends" to="/activity">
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
  return <Section title="Recommended for you" to="/for-you"><Shelf games={recs.data.items.slice(0, 14).map((x) => card(x.game))} /></Section>;
}
