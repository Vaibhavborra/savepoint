import { useSearchParams } from 'react-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { igdb, card } from '../lib/igdb';
import { metaQuery } from '../lib/queries';
import type { Game } from '../lib/types';
import { GameGrid } from '../components/game';
import { Empty, SkeletonGrid, useInView, useTitle } from '../components/ui';

const SORTS = [
  ['trending', 'Trending'], ['popular', 'Most popular'], ['top', 'Highest rated'], ['new', 'New releases'], ['upcoming', 'Upcoming'], ['name', 'A–Z'],
] as const;
const MAJOR = ['PC (Microsoft Windows)', 'PlayStation 5', 'Xbox Series X|S', 'Nintendo Switch', 'Nintendo Switch 2', 'PlayStation 4', 'Xbox One', 'iOS', 'Android', 'Mac', 'Linux'];
const thisYear = new Date().getFullYear();
const DECADES = [2020, 2010, 2000, 1990, 1980, 1970];

export default function Browse() {
  const [sp, setSp] = useSearchParams();
  const sort = sp.get('sort') ?? 'popular';
  const genre = sp.get('genre');
  const platform = sp.get('platform');
  const yearRaw = sp.get('year');
  const decade = sp.get('decade');
  const meta = useQuery(metaQuery());
  useTitle('Games');

  const params = {
    sort,
    ...(genre ? { genre: Number(genre) } : {}),
    ...(platform ? { platform: Number(platform) } : {}),
    ...(yearRaw ? { year: Number(yearRaw) } : decade ? { decade: Number(decade) } : {}),
  };
  const q = useInfiniteQuery({
    queryKey: ['browse', params],
    queryFn: ({ pageParam }) => igdb<Game[]>('browse', { ...params, page: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length >= 30 && all.length < 40 ? all.length : undefined),
    staleTime: 10 * 60_000,
  });
  const sentinel = useInView<HTMLDivElement>(() => { if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage(); }, !!q.hasNextPage);

  const set = (k: string, v: string | null) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v); else n.delete(k);
    if (k === 'year' && v) n.delete('decade');
    if (k === 'decade' && v) n.delete('year');
    setSp(n, { replace: true });
  };
  const seen = new Set<number>();
  const games = (q.data?.pages.flat() ?? []).filter((g) => !seen.has(g.id) && seen.add(g.id)).map(card);
  const platforms = meta.data?.platforms ?? [];
  const major = MAJOR.map((n) => platforms.find((p) => p.name === n)).filter(Boolean) as typeof platforms;
  const others = platforms.filter((p) => !MAJOR.includes(p.name));
  const label = SORTS.find((s) => s[0] === sort)?.[1] ?? 'Games';
  const g = meta.data?.genres.find((x) => String(x.id) === genre)?.name;
  const p = platforms.find((x) => String(x.id) === platform)?.name;

  return (
    <div className="wrap page">
      <h1 className="h1">{[label, g && `${g.toLowerCase()} games`, p && `on ${p}`, yearRaw ? `from ${yearRaw}` : decade ? `from the ${decade}s` : null].filter(Boolean).join(' ')}</h1>
      <div className="filters" style={{ marginTop: 22 }}>
        <div className="seg" role="tablist" aria-label="Sort" style={{ overflowX: 'auto', maxWidth: '100%' }}>
          {SORTS.map(([k, l]) => <button key={k} role="tab" aria-selected={sort === k} className={sort === k ? 'on' : ''} onClick={() => set('sort', k)}>{l}</button>)}
        </div>
        <select className="select" value={genre ?? ''} onChange={(e) => set('genre', e.target.value || null)} aria-label="Genre">
          <option value="">All genres</option>
          {meta.data?.genres.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <select className="select" value={platform ?? ''} onChange={(e) => set('platform', e.target.value || null)} aria-label="Platform">
          <option value="">All platforms</option>
          {major.length > 0 && <optgroup label="Popular">{major.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>}
          {others.length > 0 && <optgroup label="All platforms">{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>}
        </select>
        <select className="select" value={yearRaw ? `y${yearRaw}` : decade ? `d${decade}` : ''} aria-label="Release date"
          onChange={(e) => { const v = e.target.value; const n = new URLSearchParams(sp); n.delete('year'); n.delete('decade'); if (v.startsWith('y')) n.set('year', v.slice(1)); if (v.startsWith('d')) n.set('decade', v.slice(1)); setSp(n, { replace: true }); }}>
          <option value="">Any year</option>
          <optgroup label="Decade">{DECADES.map((d) => <option key={d} value={`d${d}`}>{d}s</option>)}</optgroup>
          <optgroup label="Year">{Array.from({ length: thisYear + 2 - 1970 }, (_, i) => thisYear + 1 - i).map((y) => <option key={y} value={`y${y}`}>{y}</option>)}</optgroup>
        </select>
        {(genre || platform || yearRaw || decade) && <button className="btn ghost sm" onClick={() => setSp(new URLSearchParams({ sort }), { replace: true })}>Clear filters</button>}
      </div>

      {q.isLoading ? <SkeletonGrid n={24} /> :
        q.isError ? <Empty icon="alert" title="Couldn’t load games">{(q.error as Error).message}</Empty> :
        games.length === 0 ? <Empty title="No games match those filters">Try a wider year range or another platform.</Empty> :
        <GameGrid games={games} titles />}
      <div ref={sentinel} style={{ height: 1 }} />
      {q.isFetchingNextPage && <div className="center" style={{ padding: 32 }}><div className="spinner" /></div>}
    </div>
  );
}
