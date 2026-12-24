import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { likeReview, likedReviews } from '../lib/db';
import { ago, errMsg, localDate, name } from '../lib/format';
import { useToast } from '../lib/toast';
import { card } from '../lib/igdb';
import type { List, Log } from '../lib/types';
import { Avatar, Cover, Stars } from './ui';
import { Icon } from './Icon';
import { useRequireAuth } from './game';

export function useLikedSet(ids: string[]) {
  return useQuery({ queryKey: ['liked-reviews', ids.join(',')], queryFn: () => likedReviews(ids), enabled: ids.length > 0, staleTime: 60_000 });
}

export function LikeReview({ log, liked }: { log: Log; liked: boolean }) {
  const [on, setOn] = useState(liked);
  const [count, setCount] = useState(log.like_count);
  const guard = useRequireAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (v: boolean) => likeReview(log.id, v),
    onError: (e, v) => { setOn(!v); setCount((c) => c + (v ? -1 : 1)); toast(errMsg(e), true); },
    onSettled: () => qc.invalidateQueries({ queryKey: ['liked-reviews'] }),
  });
  useEffect(() => setOn(liked), [liked]);
  return (
    <button className={`like-btn${on ? ' on' : ''}`} aria-pressed={on} onClick={() => guard(() => { const v = !on; setOn(v); setCount((c) => c + (v ? 1 : -1)); m.mutate(v); })}>
      <Icon name={on ? 'heartFill' : 'heart'} />
      {count > 0 ? count.toLocaleString() : 'Like'}
    </button>
  );
}

export function ReviewCard({ log, liked, withGame, clamp = true }: { log: Log; liked: boolean; withGame?: boolean; clamp?: boolean }) {
  const [reveal, setReveal] = useState(false);
  const g = log.game;
  const body = log.review ?? '';
  return (
    <article className={`review${withGame ? ' with-cover' : ''}`}>
      {withGame && g ? (
        <Link to={`/game/${g.slug}`}><Cover id={g.cover_id} name={g.name} size="cover_small" /></Link>
      ) : (
        <Link to={`/u/${log.profile?.username}`}><Avatar p={log.profile} size={40} /></Link>
      )}
      <div style={{ minWidth: 0 }}>
        {withGame && g && (
          <Link to={`/review/${log.id}`} className="review-title">{g.name}<small>{g.year}</small></Link>
        )}
        <div className="review-head" style={withGame ? { marginTop: 6 } : undefined}>
          {withGame && <Avatar p={log.profile} size={22} />}
          <Link to={`/u/${log.profile?.username}`}>Review by <b>{name(log.profile)}</b></Link>
          <Stars value={log.rating} />
          {log.liked && <Icon name="heartFill" className="" />}
          {log.replay && <span className="badge"><Icon name="replay" />Replay</span>}
          <Link to={`/review/${log.id}`} className="tiny muted">{log.played_on ? localDate(log.played_on).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ago(log.created_at)}</Link>
        </div>
        {log.spoilers && !reveal ? (
          <button className="spoiler" onClick={() => setReveal(true)}><Icon name="eye" className="" />This review may contain spoilers. Show it anyway</button>
        ) : (
          <Link to={`/review/${log.id}`}><p className={`review-body${clamp ? ' clamp' : ''}`}>{body}</p></Link>
        )}
        <div className="review-foot">
          <LikeReview log={log} liked={liked} />
          <Link to={`/review/${log.id}`} className="like-btn"><Icon name="comment" />{log.comment_count > 0 ? log.comment_count : 'Reply'}</Link>
        </div>
      </div>
    </article>
  );
}

export function ReviewList({ logs, withGame, empty }: { logs: Log[]; withGame?: boolean; empty?: React.ReactNode }) {
  const liked = useLikedSet(logs.map((l) => l.id));
  if (!logs.length) return <>{empty ?? null}</>;
  return <div>{logs.map((l) => <ReviewCard key={l.id} log={l} liked={!!liked.data?.has(l.id)} withGame={withGame} />)}</div>;
}

export function ListCard({ list }: { list: List }) {
  const items = (list.items ?? []).slice(0, 5);
  return (
    <Link to={`/list/${list.id}`} className="list-card">
      <div className="list-stack">
        {items.map((it) => it.game && <Cover key={it.game_id} id={card(it.game).cover} name={it.game.name} size="cover_small" />)}
        {Array.from({ length: Math.max(0, 5 - items.length) }, (_, i) => <div key={i} className="cover" style={{ width: 86, flex: 'none', marginRight: -38 }} />)}
      </div>
      <div>
        <div className="h3 ellipsis">{list.title}</div>
        <div className="row tiny muted" style={{ marginTop: 6, gap: 8 }}>
          <Avatar p={list.profile} size={18} />
          <span className="ellipsis">{name(list.profile)}</span>
          <span>·</span><span>{list.item_count} {list.item_count === 1 ? 'game' : 'games'}</span>
          {list.like_count > 0 && <><span>·</span><Icon name="heartFill" className="" /><span>{list.like_count}</span></>}
          {!list.is_public && <><span>·</span><Icon name="lock" className="" /></>}
        </div>
      </div>
    </Link>
  );
}
