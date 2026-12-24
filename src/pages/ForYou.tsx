import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import { allMyEntries, coLiked } from '../lib/db';
import { igdb, card } from '../lib/igdb';
import type { Game } from '../lib/types';
import { GameGrid, Shelf } from '../components/game';
import { Empty, SkeletonGrid, useTitle } from '../components/ui';

type Rec = { game: Game; score: number; because: number[] };
type RecResult = { items: Rec[]; seeds: Record<number, { name: string; slug: string }>; collab: Game[] };

// Seeds: favourites count most, then likes and high ratings. Everything already logged is excluded.
export function useRecommendations() {
  const { session, profile } = useAuth();
  const uid = session?.user.id;
  return useQuery({
    queryKey: ['recs', uid, profile?.favorites.join(',')],
    enabled: !!uid,
    staleTime: 30 * 60_000,
    queryFn: async (): Promise<RecResult> => {
      const entries = await allMyEntries();
      const w = new Map<number, number>();
      const bump = (id: number, v: number) => w.set(id, (w.get(id) ?? 0) + v);
      for (const e of entries) {
        if (e.liked) bump(e.game_id, 2);
        if (e.rating != null && e.rating >= 8) bump(e.game_id, e.rating - 6.5);
        if (e.status === 'played' && e.rating == null && !e.liked) bump(e.game_id, 0.4);
      }
      (profile?.favorites ?? []).forEach((id) => bump(id, 4));
      const seeds = [...w.entries()].sort((a, b) => b[1] - a[1]).slice(0, 50).map(([id, v]) => ({ id, w: Math.round(Math.min(v, 5) * 10) / 10 }));
      if (!seeds.length) return { items: [], seeds: {}, collab: [] };
      const exclude = entries.map((e) => e.game_id).slice(0, 3000);
      const [content, peers] = await Promise.all([
        igdb<{ items: Rec[]; seeds: RecResult['seeds'] }>('recommend', { seeds, exclude }),
        coLiked().catch(() => []),
      ]);
      // Members-with-similar-taste signal boosts matching content picks and adds its own shelf.
      const peerScore = new Map(peers.map((p) => [p.game_id, p.score]));
      content.items.forEach((x) => { x.score += Math.log2(1 + (peerScore.get(x.game.id) ?? 0)) * 1.5; });
      content.items.sort((a, b) => b.score - a.score);
      const collabIds = peers.filter((p) => !exclude.includes(p.game_id)).map((p) => p.game_id).slice(0, 24);
      const collab = collabIds.length >= 4 ? await igdb<Game[]>('games', { ids: collabIds }).catch(() => []) : [];
      return { items: content.items, seeds: content.seeds ?? {}, collab };
    },
  });
}

export default function ForYou() {
  useTitle('For you');
  const recs = useRecommendations();
  const d = recs.data;

  // Group picks by the game that inspired them.
  const groups = new Map<number, Rec[]>();
  d?.items.forEach((r) => r.because.slice(0, 1).forEach((b) => groups.set(b, [...(groups.get(b) ?? []), r])));
  const top = [...groups.entries()].filter(([, v]) => v.length >= 4).sort((a, b) => b[1].length - a[1].length).slice(0, 3);
  const used = new Set(top.flatMap(([, v]) => v.slice(0, 14).map((r) => r.game.id)));
  const rest = d?.items.filter((r) => !used.has(r.game.id)) ?? [];

  return (
    <div className="wrap page">
      <h1 className="h1">For you</h1>
      <p className="dim" style={{ marginTop: 8, maxWidth: '60ch' }}>Picked from the games you’ve liked, rated highly and pinned, and from what members with similar taste love. The more you log, the sharper it gets.</p>

      {recs.isLoading && <div className="section"><SkeletonGrid n={18} /></div>}
      {recs.isError && <div className="section"><Empty icon="alert" title="Couldn’t load recommendations">{(recs.error as Error).message}</Empty></div>}
      {d && d.items.length === 0 && (
        <div className="section">
          <Empty icon="spark" title="Tell us what you love">
            Like, rate or pin a few games and recommendations will appear here. <Link to="/games?sort=popular" style={{ textDecoration: 'underline' }}>Start with popular games</Link>.
          </Empty>
        </div>
      )}

      {top.map(([seed, list]) => (
        <section className="section" key={seed}>
          <div className="section-head">
            <h2>Because you love <Link to={`/game/${d!.seeds[seed]?.slug}`} style={{ color: 'var(--ink)' }}>{d!.seeds[seed]?.name ?? 'a favourite'}</Link></h2>
          </div>
          <Shelf games={list.slice(0, 14).map((r) => card(r.game))} />
        </section>
      ))}

      {d && d.collab.length >= 4 && (
        <section className="section">
          <div className="section-head"><h2>Members with similar taste also loved</h2></div>
          <Shelf games={d.collab.map(card)} />
        </section>
      )}

      {rest.length > 0 && (
        <section className="section">
          <div className="section-head"><h2>More picks for you</h2></div>
          <GameGrid games={rest.slice(0, 48).map((r) => card(r.game))} />
        </section>
      )}
    </div>
  );
}
