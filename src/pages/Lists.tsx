import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createList, deleteList, getList, likeList, listLiked, popularLists, recentLists, report, saveListItems, updateList } from '../lib/db';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { ago, errMsg, name } from '../lib/format';
import { card, type CardGame } from '../lib/igdb';
import { Avatar, Cover, Empty, Modal, Spinner, useTitle } from '../components/ui';
import { GameGrid, useRequireAuth } from '../components/game';
import { ListCard } from '../components/cards';
import { useOverlay } from '../components/Overlays';
import { Icon } from '../components/Icon';

export function ListsHome() {
  useTitle('Lists');
  const [tab, setTab] = useState<'popular' | 'recent'>('popular');
  const q = useQuery({ queryKey: ['lists', tab], queryFn: () => (tab === 'popular' ? popularLists(36) : recentLists(36)) });
  return (
    <div className="wrap page">
      <div className="row wrapx" style={{ justifyContent: 'space-between', gap: 16 }}>
        <div>
          <h1 className="h1">Lists</h1>
          <p className="dim" style={{ marginTop: 8 }}>Collections made by members: rankings, themes, rabbit holes and recommendations.</p>
        </div>
        <Link to="/lists/new" className="btn primary"><Icon name="plus" />New list</Link>
      </div>
      <div className="tabs" style={{ marginTop: 28 }}>
        <button className={tab === 'popular' ? 'active' : ''} onClick={() => setTab('popular')}>Popular</button>
        <button className={tab === 'recent' ? 'active' : ''} onClick={() => setTab('recent')}>Recently updated</button>
      </div>
      {q.isLoading ? <Spinner /> : q.data?.length ? <div className="list-grid">{q.data.map((l) => <ListCard key={l.id} list={l} />)}</div>
        : <Empty icon="list" title="No lists yet">Make the first one.</Empty>}
    </div>
  );
}

export function ListView() {
  const { id = '' } = useParams();
  const { session } = useAuth();
  const toast = useToast();
  const guard = useRequireAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['list', id], queryFn: () => getList(id), enabled: /^[0-9a-f-]{36}$/.test(id) });
  const lq = useQuery({ queryKey: ['list-liked', id], queryFn: () => listLiked(id), enabled: !!session });
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const l = q.data;
  useTitle(l?.title);
  const like = useMutation({
    mutationFn: (on: boolean) => likeList(id, on),
    onMutate: (on) => qc.setQueryData(['list-liked', id], on),
    onError: (e, on) => { qc.setQueryData(['list-liked', id], !on); toast(errMsg(e), true); },
    onSettled: () => qc.invalidateQueries({ queryKey: ['list', id] }),
  });
  const rep = useMutation({ mutationFn: () => report('list', id, reason.trim()), onSuccess: () => { setReporting(false); toast('Thanks. Our team will take a look.'); }, onError: (e) => toast(errMsg(e), true) });
  if (q.isLoading) return <Spinner />;
  if (!l) return <div className="wrap page"><Empty icon="list" title="List not found">It may be private or deleted.</Empty></div>;
  const mine = session?.user.id === l.user_id;
  const items = (l.items ?? []).filter((i) => i.game);
  const liked = !!lq.data;
  return (
    <div className="wrap page">
      <Link to={`/u/${l.profile?.username}`} className="row small" style={{ gap: 10 }}><Avatar p={l.profile} size={26} /><span>List by <b>{name(l.profile)}</b></span></Link>
      <h1 className="h1" style={{ marginTop: 14, maxWidth: '24ch' }}>{l.title}</h1>
      <div className="row wrapx small muted" style={{ marginTop: 10, gap: '6px 14px' }}>
        <span>{items.length} {items.length === 1 ? 'game' : 'games'}</span>
        {l.ranked && <span className="badge">Ranked</span>}
        {!l.is_public && <span className="badge"><Icon name="lock" />Private</span>}
        <span>Updated {ago(l.updated_at)}</span>
      </div>
      {l.description && <p className="prose" style={{ marginTop: 18 }}>{l.description}</p>}
      <div className="row wrapx" style={{ marginTop: 22, gap: 10 }}>
        {l.is_public && <button className={`btn ${liked ? 'outline' : ''}`} onClick={() => guard(() => like.mutate(!liked))} aria-pressed={liked} style={liked ? { color: 'var(--heart)' } : undefined}>
          <Icon name={liked ? 'heartFill' : 'heart'} />{l.like_count > 0 ? l.like_count : 'Like'}
        </button>}
        {mine && <Link to={`/list/${l.id}/edit`} className="btn"><Icon name="pen" />Edit list</Link>}
        <button className="btn ghost" onClick={async () => { await navigator.clipboard.writeText(location.href); toast('Link copied'); }}><Icon name="share" />Share</button>
        {!mine && session && <button className="btn ghost icon" aria-label="Report list" onClick={() => setReporting(true)}><Icon name="flag" /></button>}
      </div>
      <div style={{ marginTop: 36 }}>
        {items.length ? <GameGrid cls="grid lg" ranked={l.ranked} titles games={items.map((i) => card(i.game!))} /> : <Empty icon="list" title="This list is empty" />}
      </div>
      {items.some((i) => i.note) && (
        <section className="section">
          <div className="section-head"><h2>Notes</h2></div>
          {items.filter((i) => i.note).map((i) => (
            <div key={i.game_id} className="review with-cover">
              <Link to={`/game/${i.game!.slug}`}><Cover id={i.game!.cover_id} name={i.game!.name} size="cover_small" /></Link>
              <div><div className="h3">{i.game!.name}</div><p className="review-body">{i.note}</p></div>
            </div>
          ))}
        </section>
      )}
      {reporting && (
        <Modal title="Report this list" onClose={() => setReporting(false)} footer={<><button className="btn ghost" onClick={() => setReporting(false)}>Cancel</button><button className="btn primary" disabled={!reason.trim() || rep.isPending} onClick={() => rep.mutate()}>Send report</button></>}>
          <div className="modal-body"><textarea className="textarea" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="What’s wrong with this list?" /></div>
        </Modal>
      )}
    </div>
  );
}

type Item = { game: CardGame; note: string };

export function ListEdit() {
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const { session } = useAuth();
  const { openPicker } = useOverlay();
  const q = useQuery({ queryKey: ['list', id], queryFn: () => getList(id!), enabled: !!id });
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [ranked, setRanked] = useState(false);
  const [pub, setPub] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [original, setOriginal] = useState<number[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  useTitle(isNew ? 'New list' : 'Edit list');

  useEffect(() => {
    const l = q.data;
    if (!l) return;
    setTitle(l.title); setDesc(l.description ?? ''); setRanked(l.ranked); setPub(l.is_public);
    const its = (l.items ?? []).filter((i) => i.game).map((i) => ({ game: card(i.game!), note: i.note ?? '' }));
    setItems(its); setOriginal(its.map((i) => i.game.id));
  }, [q.data]);

  const save = useMutation({
    mutationFn: async () => {
      const meta = { title: title.trim(), description: desc.trim() || null, ranked, is_public: pub };
      const listId = isNew ? (await createList(meta)).id : (await updateList(id!, meta)).id;
      const keep = new Set(items.map((i) => i.game.id));
      await saveListItems(listId, items.map((i) => ({ game_id: i.game.id, note: i.note.trim() || null })), original.filter((x) => !keep.has(x)));
      return listId;
    },
    onSuccess: (listId) => {
      ['list', 'lists', 'user-lists', 'my-lists-brief', 'popular-lists'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast(isNew ? 'List created' : 'List saved');
      nav(`/list/${listId}`);
    },
    onError: (e) => toast(errMsg(e), true),
  });
  const remove = useMutation({
    mutationFn: () => deleteList(id!),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['user-lists'] }); toast('List deleted'); nav(`/u/${q.data?.profile?.username ?? ''}/lists`); },
    onError: (e) => toast(errMsg(e), true),
  });

  if (id && q.isLoading) return <Spinner />;
  if (id && q.data && q.data.user_id !== session?.user.id) return <div className="wrap page"><Empty icon="lock" title="You can only edit your own lists" /></div>;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setItems(next);
  };
  const add = () => openPicker('Add a game to this list', (g) => {
    if (items.some((i) => i.game.id === g.id)) { toast('Already in this list'); return; }
    if (items.length >= 1000) { toast('Lists are limited to 1,000 games', true); return; }
    setItems((xs) => [...xs, { game: g, note: '' }]);
  });

  return (
    <div className="wrap page narrow">
      <h1 className="h1">{isNew ? 'New list' : 'Edit list'}</h1>
      <form className="stack" style={{ marginTop: 28, gap: 20 }} onSubmit={(e) => { e.preventDefault(); if (title.trim()) save.mutate(); }}>
        <label className="field"><span>Name</span><input className="input" required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Best games to play on a rainy day" /></label>
        <label className="field"><span>Description</span><textarea className="textarea" style={{ minHeight: 100 }} maxLength={2000} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What ties these games together?" /></label>
        <div className="row wrapx" style={{ gap: 24 }}>
          <label className="check"><input type="checkbox" checked={ranked} onChange={(e) => setRanked(e.target.checked)} />Ranked list (show numbers)</label>
          <label className="check"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} />Public (anyone can see it)</label>
        </div>

        <div>
          <div className="section-head" style={{ marginBottom: 12 }}><h2>{items.length} {items.length === 1 ? 'game' : 'games'}</h2><button type="button" className="btn sm primary" onClick={add}><Icon name="plus" />Add a game</button></div>
          <div className="stack" style={{ gap: 6 }}>
            {items.map((it, i) => (
              <div key={it.game.id}
                className={`edit-item${drag === i ? ' drag' : ''}${over === i && drag !== i ? ' over' : ''}`}
                draggable
                onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { e.preventDefault(); setOver(i); }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                onDrop={(e) => { e.preventDefault(); if (drag !== null) move(drag, i); setDrag(null); setOver(null); }}>
                <span className="handle" aria-hidden="true"><Icon name="drag" /></span>
                <Cover id={it.game.cover} name={it.game.name} size="cover_small" />
                <div style={{ minWidth: 0, display: 'grid', gap: 6 }}>
                  <div className="ellipsis" style={{ fontWeight: 550 }}>{ranked && <span className="muted">{i + 1}. </span>}{it.game.name} <span className="muted tiny">{it.game.year}</span></div>
                  <input className="input" style={{ minHeight: 34, padding: '6px 10px', fontSize: 14 }} placeholder="Add a note (optional)" maxLength={500} value={it.note} onChange={(e) => setItems(items.map((x, k) => k === i ? { ...x, note: e.target.value } : x))} />
                </div>
                <div className="row" style={{ gap: 2 }}>
                  <button type="button" className="btn ghost icon sm" aria-label="Move up" onClick={() => move(i, i - 1)} disabled={i === 0}><Icon name="up" /></button>
                  <button type="button" className="btn ghost icon sm" aria-label="Move down" onClick={() => move(i, i + 1)} disabled={i === items.length - 1}><Icon name="down" /></button>
                  <button type="button" className="btn ghost icon sm" aria-label={`Remove ${it.game.name}`} onClick={() => setItems(items.filter((_, k) => k !== i))}><Icon name="x" /></button>
                </div>
              </div>
            ))}
            {!items.length && <button type="button" className="fav-empty" style={{ aspectRatio: 'auto', height: 120 }} onClick={add}><span className="row"><Icon name="plus" />Add your first game</span></button>}
          </div>
        </div>

        <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
          {!isNew ? <button type="button" className="btn danger" onClick={() => confirm('Delete this list for good?') && remove.mutate()}>Delete list</button> : <span />}
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => nav(-1)}>Cancel</button>
            <button className="btn primary" disabled={!title.trim() || save.isPending}>{save.isPending ? 'Saving…' : 'Save list'}</button>
          </div>
        </div>
      </form>
    </div>
  );
}
