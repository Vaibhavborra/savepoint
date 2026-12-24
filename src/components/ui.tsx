import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { img, type ImgSize } from '../lib/igdb';
import { Icon } from './Icon';
import type { MiniProfile } from '../lib/types';

export function Cover({ id, name, size = 'cover_big', className = '', eager }: { id: string | null; name: string; size?: ImgSize; className?: string; eager?: boolean }) {
  const [ready, setReady] = useState(false);
  const src = img(id, size);
  return (
    <div className={`cover ${className}`}>
      {src ? (
        <img
          src={src}
          srcSet={size === 'cover_big' ? `${src} 1x, ${img(id, 'cover_big_2x')} 2x` : undefined}
          alt={name}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className={ready ? 'ready' : ''}
          onLoad={() => setReady(true)}
          ref={(el) => { if (el?.complete && el.naturalWidth) setReady(true); }}
        />
      ) : (
        <div className="noart">{name}</div>
      )}
    </div>
  );
}

export function Stars({ value, size = 'sm' }: { value: number | null | undefined; size?: 'sm' | 'md' }) {
  if (!value) return null;
  const full = Math.floor(value / 2);
  const half = value % 2 === 1;
  return (
    <span className={`stars ${size}`} aria-label={`${value / 2} out of 5 stars`} title={`${value / 2} / 5`}>
      {Array.from({ length: full }, (_, i) => <Icon key={i} name="star" />)}
      {half && (
        <svg viewBox="0 0 24 24" aria-hidden="true"><defs><clipPath id="half"><rect width="12" height="24" /></clipPath></defs>
          <path clipPath="url(#half)" d="M12 2.8l2.75 5.9 6.45.75-4.8 4.4 1.3 6.35L12 17l-5.7 3.2 1.3-6.35-4.8-4.4 6.45-.75z" fill="currentColor" /></svg>
      )}
    </span>
  );
}

// Half-star input: pointer position within a star picks the half. Arrow keys work too.
export function RatingInput({ value, onChange, size }: { value: number | null; onChange: (v: number | null) => void; size?: 'lg' }) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  const pick = (i: number, e: React.PointerEvent | React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return i * 2 + ((e.clientX - r.left) < r.width / 2 ? 1 : 2);
  };
  return (
    <div
      className={`rate ${size ?? ''}`}
      role="slider"
      tabIndex={0}
      aria-label="Rating"
      aria-valuemin={0}
      aria-valuemax={10}
      aria-valuenow={value ?? 0}
      aria-valuetext={value ? `${value / 2} stars` : 'No rating'}
      onMouseLeave={() => setHover(null)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onChange(Math.min(10, (value ?? 0) + 1)); }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); const v = (value ?? 0) - 1; onChange(v <= 0 ? null : v); }
        if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') onChange(null);
      }}
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(2, shown - i * 2));
        return (
          <button
            type="button"
            key={i}
            tabIndex={-1}
            aria-hidden="true"
            onMouseMove={(e) => setHover(pick(i, e))}
            onClick={(e) => { const v = pick(i, e); onChange(v === value ? null : v); }}
          >
            <Icon name="star" />
            <span className="fill" style={{ width: `${fill * 50}%` }}><Icon name="star" /></span>
          </button>
        );
      })}
    </div>
  );
}

export function Avatar({ p, size = 32 }: { p?: Pick<MiniProfile, 'username' | 'display_name' | 'avatar_url'> | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const letter = (p?.display_name || p?.username || '?').charAt(0).toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {p?.avatar_url && !broken ? <img src={p.avatar_url} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : letter}
    </span>
  );
}

export function UserLink({ p, children }: { p?: MiniProfile | null; children?: ReactNode }) {
  if (!p) return <>{children}</>;
  return <Link to={`/u/${p.username}`}>{children ?? (p.display_name || p.username)}</Link>;
}

export function Modal({ title, onClose, children, footer, wide, className = '' }: { title?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector<HTMLElement>('[autofocus], input, textarea, button')?.focus(), 30);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className={`modal ${className}`} style={wide ? { maxWidth: 820 } : undefined} role="dialog" aria-modal="true">
        {title !== undefined && (
          <div className="modal-head">
            <div className="grow h3">{title}</div>
            <button className="btn ghost icon" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
          </div>
        )}
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ icon = 'grid', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function SkeletonGrid({ n = 12, cls = 'grid' }: { n?: number; cls?: string }) {
  return <div className={cls}>{Array.from({ length: n }, (_, i) => <div key={i} className="skel" style={{ aspectRatio: '264/374' }} />)}</div>;
}

export function Spinner() { return <div className="center"><div className="spinner" /></div>; }

export function Histogram({ hist, avg, total }: { hist: number[]; avg: number | null; total: number }) {
  const max = Math.max(1, ...hist);
  return (
    <div className="hist-wrap">
      <Icon name="star" className="muted" />
      <div className="hist" aria-label="Ratings distribution">
        {hist.map((n, i) => <div key={i} style={{ height: `${(n / max) * 100}%` }} title={`${plural(n)} at ${(i + 1) / 2} stars`} />)}
      </div>
      <div style={{ textAlign: 'right' }}>
        <div className="hist-avg">{avg ? avg.toFixed(1) : '–'}</div>
        <div className="tiny muted">{total.toLocaleString()} {total === 1 ? 'rating' : 'ratings'}</div>
      </div>
    </div>
  );
}
const plural = (n: number) => `${n} ${n === 1 ? 'rating' : 'ratings'}`;

export function useInView<T extends Element>(cb: () => void, enabled = true) {
  const ref = useRef<T>(null);
  const cbRef = useRef(cb);
  cbRef.current = cb;
  useEffect(() => {
    if (!enabled || !ref.current) return;
    const io = new IntersectionObserver((es) => es[0].isIntersecting && cbRef.current(), { rootMargin: '600px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [enabled]);
  return ref;
}

export function useTitle(t?: string | null) {
  useEffect(() => { document.title = t ? `${t} · Playlogue` : 'Playlogue · A social diary for video games'; }, [t]);
}
