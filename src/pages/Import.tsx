import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { igdb, card } from '../lib/igdb';
import { importEntries, unlinkSteam } from '../lib/db';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { errMsg, plural } from '../lib/format';
import type { Game, Status } from '../lib/types';
import { Cover, Spinner, useTitle } from '../components/ui';
import { Icon } from '../components/Icon';

type Item = { appid: number; minutes: number; recent: boolean; last: number; game: Game };
type Library = { steamid: string; persona: { name: string; avatar: string | null } | null; items: Item[]; unmatched: number; unmatchedNames: string[]; total: number };
type Choice = Status | 'skip';
type Group = 'recent' | 'played' | 'tried' | 'never';

const GROUPS: { key: Group; label: string; hint: string; def: Choice }[] = [
  { key: 'recent', label: 'Played in the last two weeks', hint: 'Probably what you’re playing now.', def: 'playing' },
  { key: 'played', label: 'Played for an hour or more', hint: 'You’ve spent real time with these.', def: 'played' },
  { key: 'tried', label: 'Played for less than an hour', hint: 'Started, but only just.', def: 'backlog' },
  { key: 'never', label: 'Never launched', hint: 'Owned but not played yet.', def: 'backlog' },
];
const LABEL: Record<Choice, string> = { played: 'Played', playing: 'Playing', backlog: 'Backlog', dropped: 'Dropped', skip: 'Don’t import' };

// Steam sign-in (OpenID 2.0): Steam sends the member back here with a signed assertion.
function startSteamSignIn() {
  const back = `${window.location.origin}${import.meta.env.BASE_URL}import`;
  const q = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': back,
    'openid.realm': window.location.origin,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });
  window.location.assign(`https://steamcommunity.com/openid/login?${q}`);
}

const groupOf = (i: Item): Group => (i.recent ? 'recent' : i.minutes >= 60 ? 'played' : i.minutes > 0 ? 'tried' : 'never');
const hours = (m: number) => (m === 0 ? 'Never played' : m < 60 ? `${m} min` : `${Math.round(m / 60).toLocaleString()} h`);

export default function Import() {
  useTitle('Import from Steam');
  const { profile, refresh } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [input, setInput] = useState('');
  const [lib, setLib] = useState<Library | null>(null);
  const [rules, setRules] = useState<Record<Group, Choice>>(() => Object.fromEntries(GROUPS.map((g) => [g.key, g.def])) as Record<Group, Choice>);
  const [off, setOff] = useState<Set<number>>(new Set());
  const [all, setAll] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  const find = useMutation({
    mutationFn: (who: string) => igdb<Library>('steam', { profile: who }),
    onSuccess: (d) => { setLib(d); setOff(new Set()); setDone(null); },
  });
  const link = useMutation({
    mutationFn: (openid: Record<string, string>) => igdb<{ steamid: string }>('steam_link', { openid }),
    onSuccess: async ({ steamid }) => { await refresh(); toast('Steam connected'); find.mutate(steamid); },
  });
  const unlink = useMutation({
    mutationFn: unlinkSteam,
    onSuccess: async () => { await refresh(); setLib(null); toast('Steam disconnected'); },
    onError: (e) => toast(errMsg(e), true),
  });

  // Coming back from Steam: verify the sign-in, then tidy the address bar.
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const q = new URLSearchParams(window.location.search);
    if (q.get('openid.mode') === 'id_res') {
      const openid: Record<string, string> = {};
      q.forEach((v, k) => { if (k.startsWith('openid.')) openid[k] = v; });
      window.history.replaceState(null, '', window.location.pathname);
      link.mutate(openid);
    } else if (q.get('openid.mode') === 'cancel') {
      window.history.replaceState(null, '', window.location.pathname);
    } else if (profile?.steam_id) {
      find.mutate(profile.steam_id);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => {
    const c: Record<Group, number> = { recent: 0, played: 0, tried: 0, never: 0 };
    lib?.items.forEach((i) => c[groupOf(i)]++);
    return c;
  }, [lib]);

  const chosen = useMemo(() => (lib?.items ?? [])
    .map((i) => ({ i, status: rules[groupOf(i)] }))
    .filter((x) => x.status !== 'skip' && !off.has(x.i.game.id)), [lib, rules, off]);

  const save = useMutation({
    mutationFn: () => {
      const seen = new Set<number>();
      const items = chosen.filter((x) => !seen.has(x.i.game.id) && seen.add(x.i.game.id)).map((x) => ({ game_id: x.i.game.id, status: x.status as Status }));
      return importEntries(items);
    },
    onSuccess: (n) => {
      setDone(n);
      ['entry', 'entries-batch', 'user-entries', 'profile-stats', 'recs', 'stats'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast(n ? `Added ${plural(n, 'game')} to your profile` : 'Everything was already on your profile');
    },
    onError: (e) => toast(errMsg(e), true),
  });

  const toggle = (id: number) => setOff((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const shown = lib ? (all ? lib.items : lib.items.slice(0, 96)) : [];

  return (
    <div className="wrap page narrow" style={{ maxWidth: 'calc(1000px + 2 * var(--gutter))' }}>
      <h1 className="h1">Bring your Steam library</h1>
      <p className="dim" style={{ marginTop: 12, maxWidth: '60ch' }}>
        Your Steam games come in with a status based on how much you’ve played them. Ratings and reviews stay yours to write, one game at a time. Games already on your profile stay exactly as they are.
      </p>

      {profile?.steam_id ? (
        <div className="steam-connect">
          <div className="mark">{lib?.persona?.avatar ? <img src={lib.persona.avatar} alt="" /> : <Icon name="steam" />}</div>
          <div>
            <h2>{lib?.persona?.name ? `Connected as ${lib.persona.name}` : 'Steam connected'}</h2>
            <p>A Steam link shows on your profile, so people can find you there.</p>
          </div>
          <div className="actions">
            <button className="btn" disabled={find.isPending} onClick={() => find.mutate(profile.steam_id!)}>{find.isPending ? 'Reading library…' : 'Refresh library'}</button>
            <button className="btn ghost" disabled={unlink.isPending} onClick={() => confirm('Disconnect Steam? Your games stay on your profile; only the Steam link is removed.') && unlink.mutate()}>Disconnect</button>
          </div>
        </div>
      ) : (
        <div className="steam-connect">
          <div className="mark"><Icon name="steam" /></div>
          <div>
            <h2>Connect your Steam account</h2>
            <p>Sign in on Steam’s own page to add a Steam link to your profile and bring in your library. Playlogue never sees your Steam password.</p>
          </div>
          <div className="actions">
            <button className="btn steam lg" disabled={link.isPending} onClick={startSteamSignIn}><Icon name="steam" />{link.isPending ? 'Connecting…' : 'Sign in through Steam'}</button>
          </div>
        </div>
      )}

      {!profile?.steam_id && (
        <details className="import-alt">
          <summary>Import without connecting</summary>
          <form className="import-find" style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); if (input.trim()) find.mutate(input.trim()); }}>
            <label className="field grow">
              <span>Steam profile link or ID</span>
              <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="steamcommunity.com/id/yourname" autoComplete="off" spellCheck={false} />
            </label>
            <button className="btn lg" disabled={!input.trim() || find.isPending}>Find my games</button>
          </form>
        </details>
      )}
      <p className="tiny muted" style={{ marginTop: 14 }}>
        Your Steam game details need to be public for this to work. In Steam, open your profile, choose Edit Profile, then Privacy Settings, and set Game details to Public. You can switch it back afterwards.
      </p>
      {(find.isError || link.isError) && <div className="notice" style={{ marginTop: 18 }}><Icon name="alert" /><span>{errMsg(find.error ?? link.error)}</span></div>}
      {(find.isPending || link.isPending) && <Spinner />}

      {lib && (
        <>
          <section className="section">
            <div className="section-head">
              <div>
                <h2>{plural(lib.items.length, 'game')} matched</h2>
                <p>Out of {lib.total.toLocaleString()} on Steam. {lib.unmatched > 0 && `${plural(lib.unmatched, 'item')} couldn’t be matched, usually tools, soundtracks and test servers.`}</p>
              </div>
            </div>
            <div className="import-rules">
              {GROUPS.map((g) => (
                <label key={g.key} className={counts[g.key] ? '' : 'empty-rule'}>
                  <span><b>{g.label}</b><small>{plural(counts[g.key], 'game')}. {g.hint}</small></span>
                  <select className="select" value={rules[g.key]} onChange={(e) => setRules({ ...rules, [g.key]: e.target.value as Choice })} disabled={!counts[g.key]}>
                    {(['played', 'playing', 'backlog', 'dropped', 'skip'] as Choice[]).map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <div><h2>Your games</h2><p>Click a game to leave it out.</p></div>
            </div>
            <div className="import-grid">
              {shown.map((i) => {
                const st = rules[groupOf(i)];
                const out = st === 'skip' || off.has(i.game.id);
                return (
                  <button key={i.appid} type="button" className={`import-item${out ? ' out' : ''}`} onClick={() => toggle(i.game.id)} aria-pressed={!out} title={i.game.name}>
                    <Cover id={card(i.game).cover} name={i.game.name} size="cover_small" />
                    <span className="import-name">{i.game.name}</span>
                    <span className="import-meta">{hours(i.minutes)}<em>{out ? 'Skipped' : LABEL[st]}</em></span>
                  </button>
                );
              })}
            </div>
            {!all && lib.items.length > shown.length && (
              <button className="btn" style={{ marginTop: 20 }} onClick={() => setAll(true)}>Show all {lib.items.length.toLocaleString()}</button>
            )}
            {lib.unmatchedNames.length > 0 && (
              <details className="import-unmatched">
                <summary>Not matched ({lib.unmatched.toLocaleString()})</summary>
                <p className="tiny muted">{lib.unmatchedNames.join(', ')}{lib.unmatched > lib.unmatchedNames.length ? ', and more' : ''}</p>
              </details>
            )}
          </section>

          <div className="import-bar">
            {done != null ? (
              <>
                <span><b>{plural(done, 'game')} added.</b> {done < chosen.length && 'The rest were already on your profile.'}</span>
                {profile && <Link to={`/u/${profile.username}/games`} className="btn primary">See your games</Link>}
              </>
            ) : (
              <>
                <span><b>{plural(chosen.length, 'game')}</b> ready to add</span>
                <button className="btn primary lg" disabled={!chosen.length || save.isPending} onClick={() => save.mutate()}>
                  {save.isPending ? 'Adding…' : `Add ${plural(chosen.length, 'game')}`}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
