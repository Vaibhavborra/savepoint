import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { feed, popularMembers, popularReviews, recentReviews, searchMembers } from '../lib/db';
import { igdb, card } from '../lib/igdb';
import { ago, name } from '../lib/format';
import type { Game } from '../lib/types';
import { Avatar, Cover, Empty, SkeletonGrid, Spinner, Stars, useInView, useTitle } from '../components/ui';
import { GameGrid } from '../components/game';
import { ReviewList } from '../components/cards';
import { FollowButton } from './Profile';
import { Icon } from '../components/Icon';

export function Search() {
  const [sp, setSp] = useSearchParams();
  const q = (sp.get('q') ?? '').trim();
  const [draft, setDraft] = useState(q);
  useTitle(q ? `Results for “${q}”` : 'Search');
  const games = useInfiniteQuery({
    queryKey: ['search-page', q],
    queryFn: ({ pageParam }) => igdb<Game[]>('search', { q, limit: 50, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length === 50 && all.length < 10 ? all.length * 50 : undefined),
    enabled: q.length >= 2,
  });
  const members = useQuery({ queryKey: ['member-search', q], queryFn: () => searchMembers(q), enabled: q.length >= 2 });
  const sentinel = useInView<HTMLDivElement>(() => { if (games.hasNextPage && !games.isFetchingNextPage) games.fetchNextPage(); }, !!games.hasNextPage);
  const list = games.data?.pages.flat() ?? [];
  return (
    <div className="wrap page">
      <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) setSp({ q: draft.trim() }); }} className="row" style={{ maxWidth: 640 }}>
        <input className="input" style={{ fontSize: 18, minHeight: 52 }} placeholder="Search every game ever made" value={draft} maxLength={100} onChange={(e) => setDraft(e.target.value)} autoFocus aria-label="Search" />
        <button className="btn primary lg">Search</button>
      </form>
      {q.length >= 2 && (
        <>
          {members.data && members.data.length > 0 && (
            <section className="section" style={{ marginTop: 36 }}>
              <div className="section-head"><h2>Members</h2></div>
              <div className="row wrapx" style={{ gap: 20 }}>
                {members.data.map((m) => (
                  <Link key={m.id} to={`/u/${m.username}`} className="row" style={{ gap: 10 }}><Avatar p={m} size={36} /><div><div style={{ fontWeight: 600 }}>{m.display_name || m.username}</div><div className="tiny muted">@{m.username}</div></div></Link>
                ))}
              </div>
            </section>
          )}
          <section className="section" style={{ marginTop: 36 }}>
            <div className="section-head"><h2>Games matching “{q}”</h2></div>
            {games.isLoading ? <SkeletonGrid n={18} /> : games.isError ? <Empty icon="alert" title="Search failed">{(games.error as Error).message}</Empty> :
              list.length ? <GameGrid games={list.map(card)} titles metaFor={(g) => g.year ?? 'TBA'} /> : <Empty icon="search" title="No games found">Check the spelling, or try the original or alternative title.</Empty>}
            <div ref={sentinel} />
            {games.isFetchingNextPage && <Spinner />}
          </section>
        </>
      )}
    </div>
  );
}

export function Members() {
  useTitle('Members');
  const q = useQuery({ queryKey: ['members'], queryFn: popularMembers });
  return (
    <div className="wrap page narrow">
      <h1 className="h1">Members</h1>
      <p className="dim" style={{ marginTop: 8 }}>Follow people whose taste you trust and their diaries will show up in your feed.</p>
      <div style={{ marginTop: 28 }}>
        {q.isLoading ? <Spinner /> : q.data?.length ? q.data.map((m) => (
          <div className="member" key={m.id}>
            <Link to={`/u/${m.username}`}><Avatar p={m} size={48} /></Link>
            <Link to={`/u/${m.username}`} style={{ minWidth: 0 }}>
              <div className="ellipsis" style={{ fontWeight: 600 }}>{m.display_name || m.username}</div>
              <div className="tiny muted">{m.games} games · {m.reviews} reviews · {m.followers} followers</div>
            </Link>
            <FollowButton id={m.id} />
          </div>
        )) : <Empty icon="users" title="No members yet" />}
      </div>
    </div>
  );
}

export function Activity() {
  useTitle('Activity');
  const q = useInfiniteQuery({
    queryKey: ['feed', 'page'],
    queryFn: ({ pageParam }) => feed(pageParam || undefined),
    initialPageParam: '',
    getNextPageParam: (last) => (last.length === 30 ? last[last.length - 1].created_at : undefined),
  });
  const sentinel = useInView<HTMLDivElement>(() => { if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage(); }, !!q.hasNextPage);
  const logs = q.data?.pages.flat() ?? [];
  return (
    <div className="wrap page narrow">
      <h1 className="h1">Activity</h1>
      <p className="dim" style={{ marginTop: 8 }}>What the people you follow have been playing.</p>
      <div style={{ marginTop: 28 }}>
        {q.isLoading ? <Spinner /> : !logs.length ? (
          <Empty icon="pulse" title="Quiet in here">Follow some members and their activity will appear here. <Link to="/members" style={{ textDecoration: 'underline' }}>Find people</Link>.</Empty>
        ) : logs.map((l) => l.game && (
          <div className="activity-item" key={l.id}>
            <Link to={`/u/${l.profile?.username}`}><Avatar p={l.profile} size={34} /></Link>
            <div style={{ minWidth: 0 }}>
              <Link to={`/u/${l.profile?.username}`}><b>{name(l.profile)}</b></Link>{' '}
              {l.review ? 'reviewed' : l.replay ? 'replayed' : 'played'}{' '}
              <Link to={l.review ? `/review/${l.id}` : `/game/${l.game.slug}`}><b>{l.game.name}</b></Link>
              <div className="row tiny muted" style={{ gap: 8, marginTop: 2 }}><Stars value={l.rating} />{l.liked && <Icon name="heartFill" />}<span>{ago(l.created_at)}</span></div>
            </div>
            <Link to={`/game/${l.game.slug}`}><Cover id={l.game.cover_id} name={l.game.name} size="cover_small" /></Link>
          </div>
        ))}
        <div ref={sentinel} />
      </div>
    </div>
  );
}

export function AllReviews() {
  useTitle('Reviews');
  const [tab, setTab] = useState<'week' | 'all' | 'recent'>('week');
  const q = useQuery({ queryKey: ['popular-reviews', tab], queryFn: () => tab === 'recent' ? recentReviews(40) : popularReviews(tab === 'week' ? 7 : 3650, 40) });
  return (
    <div className="wrap page narrow">
      <h1 className="h1">Reviews</h1>
      <div className="tabs" style={{ marginTop: 24 }}>
        <button className={tab === 'week' ? 'active' : ''} onClick={() => setTab('week')}>Popular this week</button>
        <button className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>All time</button>
        <button className={tab === 'recent' ? 'active' : ''} onClick={() => setTab('recent')}>Newest</button>
      </div>
      {q.isLoading ? <Spinner /> : <ReviewList logs={q.data ?? []} withGame empty={<Empty icon="pen" title="No reviews yet" />} />}
    </div>
  );
}
