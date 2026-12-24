import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { myEntries, myEntry, setEntry } from '../lib/db';
import { errMsg } from '../lib/format';
import type { CardGame } from '../lib/igdb';
import { gameQuery } from '../lib/queries';
import type { Entry, Status } from '../lib/types';
import { Cover, Stars } from './ui';
import { Icon } from './Icon';
import { coverTint, rgb } from '../lib/color';

export function useRequireAuth() {
  const { session } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  return (fn: () => void) => {
    if (!session) nav(`/signin?next=${encodeURIComponent(loc.pathname + loc.search)}`);
    else fn();
  };
}

export function useEntry(gameId: number | undefined) {
  const { session } = useAuth();
  const uid = session?.user.id;
  return useQuery({
    queryKey: ['entry', uid, gameId],
    queryFn: () => myEntry(gameId!),
    enabled: !!uid && !!gameId,
    staleTime: 60_000,
  });
}

// Seeds the per-game entry cache for a whole grid in one request.
export function useEntriesFor(ids: number[]) {
  const { session } = useAuth();
  const qc = useQueryClient();
  const uid = session?.user.id;
  return useQuery({
    queryKey: ['entries-batch', uid, ids.join(',')],
    enabled: !!uid && ids.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const rows = await myEntries(ids);
      const map = new Map(rows.map((r) => [r.game_id, r]));
      ids.forEach((id) => qc.setQueryData(['entry', uid, id], map.get(id) ?? null));
      return rows;
    },
  });
}

export function useEntryMutation(gameId: number) {
  const { session } = useAuth();
  const uid = session?.user.id;
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (patch: Partial<Pick<Entry, 'status' | 'liked' | 'rating'>>) => setEntry(gameId, patch),
    onMutate: async (patch) => {
      const key = ['entry', uid, gameId];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Entry | null>(key);
      qc.setQueryData(key, { user_id: uid!, game_id: gameId, status: null, liked: false, rating: null, updated_at: new Date().toISOString(), ...prev, ...patch });
      return { prev };
    },
    onError: (e, _p, ctx) => {
      qc.setQueryData(['entry', uid, gameId], ctx?.prev ?? null);
      toast(errMsg(e), true);
    },
    onSuccess: (row) => qc.setQueryData(['entry', uid, gameId], row),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['stats', gameId] });
      qc.invalidateQueries({ queryKey: ['profile-stats'] });
      qc.invalidateQueries({ queryKey: ['user-entries'] });
      qc.invalidateQueries({ queryKey: ['recs'] });
    },
  });
}

const STATUS_LABEL: Record<Status, string> = { played: 'Played', playing: 'Playing', backlog: 'Backlog', dropped: 'Dropped' };
export const statusLabel = (s: Status) => STATUS_LABEL[s];

function QuickActions({ game }: { game: CardGame }) {
  const { data: e } = useEntry(game.id);
  const m = useEntryMutation(game.id);
  const guard = useRequireAuth();
  const toast = useToast();
  const act = (ev: React.MouseEvent, fn: () => void) => { ev.preventDefault(); ev.stopPropagation(); guard(fn); };
  const status = e?.status ?? null;
  const toggle = (s: Status, label: string) => {
    const next = status === s ? null : s;
    m.mutate({ status: next });
    toast(next ? `${label}: ${game.name}` : `Removed from ${label.toLowerCase()}`);
  };
  return (
    <div className="poster-quick">
      <button className={`qbtn played${status === 'played' ? ' on' : ''}`} aria-label="Played" title="Played" onClick={(ev) => act(ev, () => toggle('played', 'Played'))}><Icon name="played" /></button>
      <button className={`qbtn liked${e?.liked ? ' on' : ''}`} aria-label="Like" title="Like" onClick={(ev) => act(ev, () => { m.mutate({ liked: !e?.liked }); })}><Icon name={e?.liked ? 'heartFill' : 'heart'} /></button>
      <button className={`qbtn backlog${status === 'backlog' ? ' on' : ''}`} aria-label="Backlog" title="Add to backlog" onClick={(ev) => act(ev, () => toggle('backlog', 'Backlog'))}><Icon name="backlog" /></button>
    </div>
  );
}

export function Poster({ game, rank, title, meta, eager, quick = true, onHover }: { game: CardGame; rank?: number; title?: boolean; meta?: React.ReactNode; eager?: boolean; quick?: boolean; onHover?: (tint: string | null) => void }) {
  const [hot, setHot] = useState(false);
  const qc = useQueryClient();
  // Each cover lights its own hover glow with a colour taken from its art.
  const warm = (el: HTMLElement) => {
    setHot(true);
    coverTint(game.cover).then((t) => {
      if (t) el.style.setProperty('--glow', rgb(t));
      onHover?.(t ? rgb(t) : null);
    });
  };
  return (
    <Link
      to={`/game/${game.slug}`}
      className={`poster${rank !== undefined ? ' ranked' : ''}`}
      title={game.year ? `${game.name} (${game.year})` : game.name}
      onMouseEnter={(e) => { warm(e.currentTarget); qc.prefetchQuery(gameQuery(game.slug)).catch(() => {}); }}
      onFocus={(e) => warm(e.currentTarget)}
    >
      {rank !== undefined && <span className="rank">{rank}</span>}
      <Cover id={game.cover} name={game.name} eager={eager} />
      {quick && hot && <QuickActions game={game} />}
      {title && <div className="poster-title">{game.name}</div>}
      {meta && <div className="poster-meta">{meta}</div>}
    </Link>
  );
}

export function GameGrid({ games, cls = 'grid', ranked, titles, metaFor }: { games: CardGame[]; cls?: string; ranked?: boolean; titles?: boolean; metaFor?: (g: CardGame) => React.ReactNode }) {
  useEntriesFor(games.map((g) => g.id));
  return (
    <div className={cls}>
      {games.map((g, i) => <Poster key={g.id} game={g} rank={ranked ? i + 1 : undefined} title={titles} meta={metaFor?.(g)} eager={i < 8} />)}
    </div>
  );
}

export function Shelf({ games, metaFor, ranked, titles }: { games: CardGame[]; metaFor?: (g: CardGame) => React.ReactNode; ranked?: boolean; titles?: boolean }) {
  useEntriesFor(games.map((g) => g.id));
  return (
    <div className={`shelf${ranked ? ' ranked' : ''}`}>
      {games.map((g, i) => <Poster key={g.id} game={g} rank={ranked ? i + 1 : undefined} title={titles} meta={metaFor?.(g)} eager={i < 7} />)}
    </div>
  );
}

export function EntryMeta({ e }: { e: Pick<Entry, 'rating' | 'liked'> }) {
  return (
    <>
      <Stars value={e.rating} />
      {e.liked && <Icon name="heartFill" className="tiny" />}
    </>
  );
}
