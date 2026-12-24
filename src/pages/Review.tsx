import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addComment, comments, deleteComment, getLog, report } from '../lib/db';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { ago, errMsg, longDate, name } from '../lib/format';
import { card } from '../lib/igdb';
import { Avatar, Cover, Empty, Modal, Spinner, Stars, useTitle } from '../components/ui';
import { LikeReview, useLikedSet } from '../components/cards';
import { useRequireAuth } from '../components/game';
import { useOverlay } from '../components/Overlays';
import { Icon } from '../components/Icon';

function Report({ kind, id, label }: { kind: 'review' | 'comment'; id: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const toast = useToast();
  const guard = useRequireAuth();
  const m = useMutation({ mutationFn: () => report(kind, id, reason.trim()), onSuccess: () => { toast('Thanks. Our team will take a look.'); setOpen(false); }, onError: (e) => toast(errMsg(e), true) });
  return (
    <>
      <button className="like-btn" onClick={() => guard(() => setOpen(true))}><Icon name="flag" />{label}</button>
      {open && (
        <Modal title={`Report this ${kind}`} onClose={() => setOpen(false)} footer={<><button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" disabled={!reason.trim() || m.isPending} onClick={() => m.mutate()}>Send report</button></>}>
          <div className="modal-body"><textarea className="textarea" placeholder="Tell us what’s wrong" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></div>
        </Modal>
      )}
    </>
  );
}

export default function Review() {
  const { id = '' } = useParams();
  const { session } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const guard = useRequireAuth();
  const { openLog } = useOverlay();
  const q = useQuery({ queryKey: ['log', id], queryFn: () => getLog(id), enabled: /^[0-9a-f-]{36}$/.test(id) });
  const cq = useQuery({ queryKey: ['comments', id], queryFn: () => comments(id), enabled: !!q.data });
  const liked = useLikedSet(q.data ? [q.data.id] : []);
  const [body, setBody] = useState('');
  const [reveal, setReveal] = useState(false);
  const log = q.data;
  useTitle(log ? `${name(log.profile)}’s review of ${log.game?.name}` : null);

  const add = useMutation({
    mutationFn: () => addComment(id, body.trim()),
    onSuccess: (c) => { qc.setQueryData(['comments', id], [...(cq.data ?? []), c]); setBody(''); qc.invalidateQueries({ queryKey: ['log', id] }); },
    onError: (e) => toast(errMsg(e), true),
  });
  const del = useMutation({
    mutationFn: (cid: string) => deleteComment(cid),
    onSuccess: (_, cid) => { qc.setQueryData(['comments', id], (cq.data ?? []).filter((c) => c.id !== cid)); toast('Comment deleted'); },
    onError: (e) => toast(errMsg(e), true),
  });

  if (q.isLoading) return <Spinner />;
  if (!log || !log.game) return <div className="wrap page"><Empty icon="pen" title="Review not found">It may have been deleted.</Empty></div>;
  const g = log.game;
  const mine = session?.user.id === log.user_id;

  return (
    <div className="wrap page narrow">
      <div style={{ display: 'grid', gridTemplateColumns: '120px minmax(0,1fr)', gap: 28 }}>
        <Link to={`/game/${g.slug}`}><Cover id={g.cover_id} name={g.name} eager /></Link>
        <div style={{ minWidth: 0 }}>
          <Link to={`/u/${log.profile?.username}`} className="row small" style={{ gap: 10 }}>
            <Avatar p={log.profile} size={28} /><span>Review by <b>{name(log.profile)}</b></span>
          </Link>
          <Link to={`/game/${g.slug}`}><h1 className="h1" style={{ marginTop: 14 }}>{g.name} <span className="muted" style={{ fontFamily: 'var(--sans)', fontSize: 18, fontWeight: 400 }}>{g.year}</span></h1></Link>
          <div className="row wrapx small muted" style={{ marginTop: 10, gap: '6px 14px' }}>
            <Stars value={log.rating} size="md" />
            {log.liked && <span className="row" style={{ gap: 4, color: 'var(--heart)' }}><Icon name="heartFill" />Liked</span>}
            {log.replay && <span className="badge"><Icon name="replay" />Replay</span>}
            {log.played_on && <span>Played {longDate(log.played_on)}</span>}
            {log.platform && <span>on {log.platform}</span>}
          </div>
        </div>
      </div>

      <div style={{ marginTop: 32 }}>
        {log.review ? (
          log.spoilers && !reveal && !mine ? (
            <button className="spoiler" onClick={() => setReveal(true)}><Icon name="eye" />This review contains spoilers. Show it</button>
          ) : <p className="prose serif">{log.review}</p>
        ) : <p className="muted">Logged without a review.</p>}
      </div>

      <div className="review-foot" style={{ marginTop: 24, paddingBottom: 20, borderBottom: '1px solid var(--line)' }}>
        <LikeReview log={log} liked={!!liked.data?.has(log.id)} />
        {mine && <button className="like-btn" onClick={() => openLog(card(g), log)}><Icon name="pen" />Edit</button>}
        {!mine && <Report kind="review" id={log.id} label="Report" />}
        <span className="tiny" style={{ marginLeft: 'auto' }}>{log.updated_at !== log.created_at ? 'Edited · ' : ''}{ago(log.created_at)}</span>
      </div>

      <section style={{ marginTop: 32 }}>
        <div className="section-head"><h2>{cq.data?.length ? `${cq.data.length} ${cq.data.length === 1 ? 'reply' : 'replies'}` : 'Replies'}</h2></div>
        {cq.data?.map((c) => (
          <div key={c.id} className="review" style={{ paddingBlock: 16 }}>
            <Link to={`/u/${c.profile?.username}`}><Avatar p={c.profile} size={32} /></Link>
            <div style={{ minWidth: 0 }}>
              <div className="review-head"><Link to={`/u/${c.profile?.username}`}><b>{name(c.profile)}</b></Link><span className="tiny">{ago(c.created_at)}</span></div>
              <p className="review-body" style={{ marginTop: 4 }}>{c.body}</p>
              <div className="review-foot" style={{ marginTop: 6 }}>
                {(session?.user.id === c.user_id || mine) && <button className="like-btn" onClick={() => confirm('Delete this reply?') && del.mutate(c.id)}><Icon name="trash" />Delete</button>}
                {session && session.user.id !== c.user_id && <Report kind="comment" id={c.id} label="Report" />}
              </div>
            </div>
          </div>
        ))}
        {session ? (
          <form style={{ display: 'grid', gap: 10, marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); if (body.trim()) add.mutate(); }}>
            <textarea className="textarea" style={{ minHeight: 90 }} placeholder="Write a reply…" value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} aria-label="Reply" />
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="tiny muted">{body.length} / 1,000</span>
              <button className="btn primary" disabled={!body.trim() || add.isPending}>Post reply</button>
            </div>
          </form>
        ) : (
          <div className="notice" style={{ marginTop: 16 }}><Icon name="comment" /><span><button className="like-btn" style={{ color: 'var(--ink)', textDecoration: 'underline', padding: 0 }} onClick={() => guard(() => {})}>Sign in</button> to reply.</span></div>
        )}
      </section>
    </div>
  );
}
