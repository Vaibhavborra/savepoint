import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addToList, createList, createLog, deleteLog, myListsBrief, myLogsFor, searchMembers, updateLog, type LogInput } from '../lib/db';
import { igdb, card, type CardGame } from '../lib/igdb';
import { errMsg, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { useAuth } from '../lib/auth';
import type { Game, Log, MiniProfile } from '../lib/types';
import { Avatar, Cover, Modal, RatingInput } from './ui';
import { Icon } from './Icon';

export type LogTarget = CardGame & { platforms?: string[] };

interface Overlay {
  openLog: (g: LogTarget, existing?: Log) => void;
  openAddToList: (g: CardGame) => void;
  openPicker: (title: string, onPick: (g: CardGame) => void) => void;
  openSearch: () => void;
}
const Ctx = createContext<Overlay>(null!);
export const useOverlay = () => useContext(Ctx);

type State =
  | { kind: 'log'; game: LogTarget; existing?: Log }
  | { kind: 'list'; game: CardGame }
  | { kind: 'pick'; title: string; onPick: (g: CardGame) => void }
  | { kind: 'search' }
  | null;

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(null);
  const close = useCallback(() => setState(null), []);
  const api = useMemo<Overlay>(() => ({
    openLog: (game, existing) => setState({ kind: 'log', game, existing }),
    openAddToList: (game) => setState({ kind: 'list', game }),
    openPicker: (title, onPick) => setState({ kind: 'pick', title, onPick }),
    openSearch: () => setState({ kind: 'search' }),
  }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setState({ kind: 'search' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <Ctx.Provider value={api}>
      {children}
      {state?.kind === 'log' && <LogModal game={state.game} existing={state.existing} onClose={close} />}
      {state?.kind === 'list' && <AddToListModal game={state.game} onClose={close} />}
      {state?.kind === 'pick' && <PickerModal title={state.title} onPick={(g) => { close(); state.onPick(g); }} onClose={close} />}
      {state?.kind === 'search' && <SearchPalette onClose={close} />}
    </Ctx.Provider>
  );
}

// ------------------------------------------------------------------ log / review
function LogModal({ game, existing, onClose }: { game: LogTarget; existing?: Log; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const nav = useNavigate();
  const { profile } = useAuth();
  const [dated, setDated] = useState(existing ? !!existing.played_on : true);
  const [date, setDate] = useState(existing?.played_on ?? today());
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [liked, setLiked] = useState(existing?.liked ?? false);
  const [review, setReview] = useState(existing?.review ?? '');
  const [spoilers, setSpoilers] = useState(existing?.spoilers ?? false);
  const [replay, setReplay] = useState(existing?.replay ?? false);
  const [platform, setPlatform] = useState(existing?.platform ?? '');
  // One review per game per account: if another entry already carries the review, this one can't.
  const mine = useQuery({ queryKey: ['my-logs', game.id], queryFn: () => myLogsFor(game.id) });
  const prior = mine.data?.find((l) => l.review && l.id !== existing?.id);
  const max = 8000;

  const invalidate = () => {
    ['entry', 'reviews', 'my-logs', 'stats', 'profile-stats', 'user-logs', 'user-entries', 'log', 'recs', 'feed', 'popular-reviews']
      .forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  };
  const save = useMutation({
    mutationFn: () => {
      const input: LogInput = {
        played_on: dated ? date : null, rating, liked,
        review: !prior && review.trim() ? review.trim() : null, spoilers: review.trim() ? spoilers : false, replay,
        platform: platform || null,
      };
      return existing ? updateLog(existing.id, input) : createLog(game.id, input);
    },
    onSuccess: (log) => {
      invalidate();
      toast(existing ? 'Entry updated' : log.review ? 'Review published' : 'Added to your diary');
      onClose();
    },
    onError: (e) => toast(errMsg(e), true),
  });
  const remove = useMutation({
    mutationFn: () => deleteLog(existing!.id),
    onSuccess: () => { invalidate(); toast('Entry deleted'); onClose(); if (location.pathname.startsWith('/review/')) nav(profile ? `/u/${profile.username}` : '/'); },
    onError: (e) => toast(errMsg(e), true),
  });

  return (
    <Modal
      title={existing ? 'Edit diary entry' : 'I played…'}
      onClose={onClose}
      footer={
        <>
          {existing && <button className="btn danger" style={{ marginRight: 'auto' }} disabled={remove.isPending} onClick={() => confirm('Delete this entry? This cannot be undone.') && remove.mutate()}>Delete</button>}
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={save.isPending || review.length > max} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save'}</button>
        </>
      }
    >
      <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '96px minmax(0,1fr)', gap: 22 }}>
        <Cover id={game.cover} name={game.name} />
        <div className="stack" style={{ gap: 18 }}>
          <div>
            <div className="serif" style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.15 }}>{game.name}</div>
            {game.year && <div className="muted small">{game.year}</div>}
          </div>
          <div className="row wrapx" style={{ gap: 18 }}>
            <label className="check"><input type="checkbox" checked={dated} onChange={(e) => setDated(e.target.checked)} />Played on</label>
            <input className="input" type="date" style={{ width: 'auto', minHeight: 38 }} value={date} max={today()} min="1970-01-01" disabled={!dated} onChange={(e) => setDate(e.target.value)} aria-label="Date played" />
            <label className="check"><input type="checkbox" checked={replay} onChange={(e) => setReplay(e.target.checked)} />Replay</label>
          </div>
          {prior ? (
            <div className="notice">
              <Icon name="pen" />
              <span>You’ve already reviewed this game, and each account gets one review per game. This entry will go in your diary. <Link to={`/review/${prior.id}`} onClick={onClose} style={{ textDecoration: 'underline' }}>Edit your review</Link></span>
            </div>
          ) : (
            <>
              <textarea
                className="textarea"
                placeholder="Add a review…"
                value={review}
                maxLength={max}
                onChange={(e) => setReview(e.target.value)}
                aria-label="Review"
              />
              <div className="row wrapx" style={{ justifyContent: 'space-between', marginTop: -10 }}>
                <label className="check"><input type="checkbox" checked={spoilers} disabled={!review.trim()} onChange={(e) => setSpoilers(e.target.checked)} />Contains spoilers</label>
                <span className="tiny muted">{review.length.toLocaleString()} / {max.toLocaleString()}</span>
              </div>
            </>
          )}
          <div className="row wrapx" style={{ gap: 24, alignItems: 'flex-end' }}>
            <div className="field"><span>Rating</span><RatingInput value={rating} onChange={setRating} /></div>
            <div className="field"><span>Like</span>
              <button type="button" className={`like-btn${liked ? ' on' : ''}`} style={{ height: 34 }} onClick={() => setLiked(!liked)} aria-pressed={liked}>
                <Icon name={liked ? 'heartFill' : 'heart'} className="" />
              </button>
            </div>
            <label className="field grow" style={{ minWidth: 160 }}>
              <span>Platform</span>
              {game.platforms?.length ? (
                <select className="select" value={platform} onChange={(e) => setPlatform(e.target.value)}>
                  <option value="">Not specified</option>
                  {game.platforms.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              ) : (
                <input className="input" value={platform} maxLength={60} onChange={(e) => setPlatform(e.target.value)} placeholder="Optional" />
              )}
            </label>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ add to list
function AddToListModal({ game, onClose }: { game: CardGame; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const nav = useNavigate();
  const lists = useQuery({ queryKey: ['my-lists-brief'], queryFn: myListsBrief });
  const [title, setTitle] = useState('');
  const add = useMutation({
    mutationFn: async (id: string | null) => {
      const listId = id ?? (await createList({ title: title.trim(), description: null, ranked: false, is_public: true })).id;
      await addToList(listId, game.id);
      return listId;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ['my-lists-brief'] });
      qc.invalidateQueries({ queryKey: ['list', id] });
      qc.invalidateQueries({ queryKey: ['user-lists'] });
      toast(`Added ${game.name}`);
      onClose();
    },
    onError: (e) => toast(/duplicate key/.test(String((e as Error).message)) ? 'Already in that list' : errMsg(e), true),
  });
  return (
    <Modal title={`Add “${game.name}” to a list`} onClose={onClose}>
      <div className="modal-body stack">
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (title.trim()) add.mutate(null); }}>
          <input className="input grow" placeholder="New list name" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
          <button className="btn primary" disabled={!title.trim() || add.isPending}>Create</button>
        </form>
        <div className="card divide" style={{ maxHeight: 340, overflowY: 'auto' }}>
          {lists.isLoading && <div className="center" style={{ padding: 24 }}><div className="spinner" /></div>}
          {lists.data?.length === 0 && <div className="muted small" style={{ padding: 16 }}>You don’t have any lists yet.</div>}
          {lists.data?.map((l) => (
            <button key={l.id} className="row" style={{ width: '100%', padding: '12px 16px', border: 0, background: 'none', textAlign: 'left' }} disabled={add.isPending} onClick={() => add.mutate(l.id)}>
              <span className="grow ellipsis">{l.title}</span>
              {!l.is_public && <Icon name="lock" className="muted" />}
              <span className="tiny muted">{l.item_count}</span>
            </button>
          ))}
        </div>
        <button className="btn ghost sm" style={{ justifySelf: 'start' }} onClick={() => { onClose(); nav('/lists/new'); }}>Open the full list editor</button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ search
function useDebounced<T>(v: T, ms = 220) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

export function useGameSearch(q: string, limit = 10) {
  const dq = useDebounced(q.trim());
  return useQuery({
    queryKey: ['search', dq, limit],
    queryFn: () => igdb<Game[]>('search', { q: dq, limit }),
    enabled: dq.length >= 2,
    staleTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });
}

function GameResult({ g, on, onPick, onHover }: { g: Game; on: boolean; onPick: () => void; onHover: () => void }) {
  const c = card(g);
  const plats = (g as Game & { platforms?: { abbreviation?: string }[] }).platforms?.map((p) => p.abbreviation).filter(Boolean).slice(0, 4).join(' · ');
  return (
    <button className={`palette-item${on ? ' on' : ''}`} onClick={onPick} onMouseMove={onHover}>
      <Cover id={c.cover} name="" size="cover_small" />
      <div className="grow">
        <div className="ellipsis" style={{ fontWeight: 550 }}>{g.name}</div>
        <div className="tiny muted ellipsis">{[c.year, plats].filter(Boolean).join('  ·  ') || 'Unreleased'}</div>
      </div>
    </button>
  );
}

const RECENT = 'sp:recent-search';
const recentGet = (): CardGame[] => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]').slice(0, 6); } catch { return []; } };
const recentPush = (g: CardGame) => localStorage.setItem(RECENT, JSON.stringify([g, ...recentGet().filter((x) => x.id !== g.id)].slice(0, 6)));

function SearchPalette({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const games = useGameSearch(q, 8);
  const dq = useDebounced(q.trim());
  const members = useQuery({ queryKey: ['member-search', dq], queryFn: () => searchMembers(dq), enabled: dq.length >= 2, staleTime: 60_000 });
  const recent = recentGet();
  const showRecent = q.trim().length < 2;
  const items: ({ t: 'g'; g: CardGame; raw?: Game } | { t: 'm'; m: MiniProfile })[] = showRecent
    ? recent.map((g) => ({ t: 'g' as const, g }))
    : [...(games.data ?? []).map((g) => ({ t: 'g' as const, g: card(g), raw: g })), ...(members.data ?? []).slice(0, 4).map((m) => ({ t: 'm' as const, m }))];
  useEffect(() => setI(0), [q]);

  const go = (k: number) => {
    const it = items[k];
    if (!it) { if (q.trim()) { nav(`/search?q=${encodeURIComponent(q.trim())}`); onClose(); } return; }
    if (it.t === 'g') { recentPush(it.g); nav(`/game/${it.g.slug}`); } else nav(`/u/${it.m.username}`);
    onClose();
  };

  return (
    <Modal onClose={onClose} className="palette">
      <div className="palette-input">
        <Icon name="search" />
        <input
          autoFocus
          placeholder="Search every game, or find a member"
          value={q}
          maxLength={100}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
            if (e.key === 'Enter') { e.preventDefault(); e.metaKey || e.ctrlKey ? go(-1) : go(i); }
          }}
          aria-label="Search"
        />
        {games.isFetching && <div className="spinner" style={{ width: 16, height: 16 }} />}
      </div>
      <div className="palette-list">
        {showRecent && recent.length > 0 && <div className="palette-label">Recent</div>}
        {showRecent && recent.length === 0 && <div className="palette-label" style={{ paddingBlock: 18 }}>Type at least two letters. Every game ever released is in here, including the obscure ones.</div>}
        {!showRecent && games.data?.length === 0 && members.data?.length === 0 && !games.isFetching && <div className="palette-label" style={{ paddingBlock: 18 }}>Nothing matches “{q}”.</div>}
        {items.map((it, k) => it.t === 'g'
          ? (it.raw
              ? <GameResult key={`g${it.g.id}`} g={it.raw} on={k === i} onPick={() => go(k)} onHover={() => setI(k)} />
              : <button key={`g${it.g.id}`} className={`palette-item${k === i ? ' on' : ''}`} onClick={() => go(k)} onMouseMove={() => setI(k)}>
                  <Cover id={it.g.cover} name="" size="cover_small" />
                  <div className="grow"><div className="ellipsis" style={{ fontWeight: 550 }}>{it.g.name}</div><div className="tiny muted">{it.g.year}</div></div>
                </button>)
          : <button key={`m${it.m.id}`} className={`palette-item${k === i ? ' on' : ''}`} onClick={() => go(k)} onMouseMove={() => setI(k)}>
              <Avatar p={it.m} size={38} />
              <div className="grow"><div className="ellipsis" style={{ fontWeight: 550 }}>{it.m.display_name || it.m.username}</div><div className="tiny muted">@{it.m.username}</div></div>
            </button>)}
      </div>
      <div className="palette-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> to move</span><span><kbd>Enter</kbd> to open</span><span className="hide-sm"><kbd>Ctrl</kbd> <kbd>Enter</kbd> for all results</span></div>
    </Modal>
  );
}

// ------------------------------------------------------------------ game picker
function PickerModal({ title, onPick, onClose }: { title: string; onPick: (g: CardGame) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const res = useGameSearch(q, 12);
  const list = res.data ?? [];
  return (
    <Modal title={title} onClose={onClose} className="palette">
      <div className="palette-input">
        <Icon name="search" />
        <input autoFocus placeholder="Search for a game" value={q} maxLength={100} onChange={(e) => { setQ(e.target.value); setI(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(list.length - 1, x + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
            if (e.key === 'Enter' && list[i]) { e.preventDefault(); onPick(card(list[i])); }
          }} />
        {res.isFetching && <div className="spinner" style={{ width: 16, height: 16 }} />}
      </div>
      <div className="palette-list">
        {list.map((g, k) => <GameResult key={g.id} g={g} on={k === i} onPick={() => onPick(card(g))} onHover={() => setI(k)} />)}
        {q.trim().length < 2 && <div className="palette-label" style={{ paddingBlock: 18 }}>Start typing a title.</div>}
      </div>
    </Modal>
  );
}
