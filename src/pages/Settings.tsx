import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Factor, UserIdentity } from '@supabase/supabase-js';
import { appUrl, supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { exportMyData, updateProfile, usernameFree } from '../lib/db';
import { errMsg } from '../lib/format';
import { Avatar, Modal, Spinner, useTitle } from '../components/ui';
import { Icon } from '../components/Icon';
import { PasswordField, strength } from './Auth';

// Re-encode avatars in the browser: square crop, 320px, WebP. Strips EXIF (GPS, camera data).
async function processAvatar(file: File): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG, JPEG or WebP image.');
  if (file.size > 8 * 1024 * 1024) throw new Error('That image is over 8 MB.');
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = 320;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 320, 320);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not process image.'))), 'image/webp', 0.88));
}

function ProfileSection() {
  const { profile, refresh, session } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState({ username: '', display_name: '', bio: '', location: '', website: '' });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => { if (profile) setF({ username: profile.username, display_name: profile.display_name ?? '', bio: profile.bio ?? '', location: profile.location ?? '', website: profile.website ?? '' }); }, [profile]);
  const u = f.username.toLowerCase();
  const valid = /^[a-z0-9_]{3,20}$/.test(u);
  const free = useQuery({ queryKey: ['username-free', u], queryFn: () => usernameFree(u), enabled: valid && u !== profile?.username });
  if (!profile) return null;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    let website = f.website.trim();
    if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
    try { if (website) new URL(website); } catch { return toast('That website address isn’t valid.', true); }
    setBusy(true);
    try {
      await updateProfile({ username: u, display_name: f.display_name.trim() || null, bio: f.bio.trim() || null, location: f.location.trim() || null, website: website || null, onboarded: true });
      await refresh();
      qc.invalidateQueries({ queryKey: ['profile'] });
      toast('Profile saved');
    } catch (er) { toast(errMsg(er), true); } finally { setBusy(false); }
  };

  const upload = async (file?: File) => {
    if (!file || !session) return;
    setUploading(true);
    try {
      const blob = await processAvatar(file);
      const folder = session.user.id;
      const { data: old } = await supabase.storage.from('avatars').list(folder);
      const path = `${folder}/${Date.now()}.webp`;
      const { error } = await supabase.storage.from('avatars').upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000' });
      if (error) throw error;
      const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
      await updateProfile({ avatar_url: url });
      if (old?.length) await supabase.storage.from('avatars').remove(old.map((o) => `${folder}/${o.name}`));
      await refresh();
      qc.invalidateQueries({ queryKey: ['profile'] });
      toast('Photo updated');
    } catch (er) { toast(errMsg(er), true); } finally { setUploading(false); }
  };

  return (
    <section id="profile">
      <h2>Profile</h2>
      <p className="muted small">This is public.</p>
      <div className="row" style={{ gap: 18, marginTop: 22 }}>
        <Avatar p={profile} size={72} />
        <label className="btn outline sm" style={{ cursor: 'pointer' }}>
          {uploading ? 'Uploading…' : 'Upload photo'}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr" onChange={(e) => upload(e.target.files?.[0])} disabled={uploading} />
        </label>
        {profile.avatar_url && <button className="btn ghost sm" onClick={async () => { await updateProfile({ avatar_url: null }); await refresh(); }}>Remove</button>}
      </div>
      <form className="stack" style={{ marginTop: 22, maxWidth: 520 }} onSubmit={save}>
        <label className="field">
          <span>Username</span>
          <input className="input" value={f.username} maxLength={20} required onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} />
          <span className="hint">{!valid ? '3–20 lowercase letters, numbers or underscores.' : u === profile.username ? `Your profile: /u/${u}` : free.isFetching ? 'Checking…' : free.data ? 'Available' : 'That username is taken.'}</span>
        </label>
        <label className="field"><span>Display name</span><input className="input" value={f.display_name} maxLength={40} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></label>
        <label className="field"><span>Bio</span><textarea className="textarea" style={{ minHeight: 90 }} value={f.bio} maxLength={300} onChange={(e) => setF({ ...f, bio: e.target.value })} /><span className="hint">{f.bio.length} / 300</span></label>
        <div className="row wrapx" style={{ gap: 16 }}>
          <label className="field grow"><span>Location</span><input className="input" value={f.location} maxLength={40} onChange={(e) => setF({ ...f, location: e.target.value })} /></label>
          <label className="field grow"><span>Website</span><input className="input" value={f.website} maxLength={120} inputMode="url" onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="example.com" /></label>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Link to={`/u/${profile.username}`} className="small muted">Change your top four on your profile</Link>
          <button className="btn primary" disabled={busy || !valid || (u !== profile.username && free.data !== true)}>{busy ? 'Saving…' : 'Save profile'}</button>
        </div>
      </form>
    </section>
  );
}

function AccountSection() {
  const { session } = useAuth();
  const toast = useToast();
  const [identities, setIdentities] = useState<UserIdentity[]>([]);
  const [email, setEmail] = useState('');
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => supabase.auth.getUserIdentities().then(({ data }) => setIdentities(data?.identities ?? []));
  useEffect(() => { load(); }, []);
  const user = session?.user;
  if (!user) return null;
  const hasPassword = identities.some((i) => i.provider === 'email');
  const google = identities.find((i) => i.provider === 'google');

  return (
    <section id="account">
      <h2>Account</h2>
      <p className="muted small">Signed in as {user.email}</p>

      <form className="stack" style={{ marginTop: 22, maxWidth: 520 }} onSubmit={async (e) => {
        e.preventDefault(); setBusy('email');
        const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: appUrl('settings') });
        setBusy('');
        if (error) toast(errMsg(error), true); else { toast('Check both inboxes to confirm the change'); setEmail(''); }
      }}>
        <label className="field"><span>Change email</span>
          <div className="row"><input className="input" type="email" required value={email} maxLength={254} placeholder="new@example.com" onChange={(e) => setEmail(e.target.value)} /><button className="btn" disabled={busy === 'email'}>Update</button></div>
          <span className="hint">We’ll send confirmation links to your current and new addresses.</span>
        </label>
      </form>

      <form className="stack" style={{ marginTop: 28, maxWidth: 520 }} onSubmit={async (e) => {
        e.preventDefault();
        if (pw.length < 10 || strength(pw) < 2) return toast('Choose a longer, less guessable password.', true);
        setBusy('pw');
        if (hasPassword) {
          const { error } = await supabase.auth.signInWithPassword({ email: user.email!, password: cur });
          if (error) { setBusy(''); return toast('Your current password is incorrect.', true); }
        }
        const { error } = await supabase.auth.updateUser({ password: pw });
        setBusy('');
        if (error) return toast(errMsg(error), true);
        await supabase.auth.signOut({ scope: 'others' });
        toast('Password updated. Other devices were signed out.');
        setCur(''); setPw(''); load();
      }}>
        <div className="h3">{hasPassword ? 'Change password' : 'Add a password'}</div>
        {hasPassword && <PasswordField value={cur} onChange={setCur} label="Current password" autoComplete="current-password" />}
        <PasswordField value={pw} onChange={setPw} label="New password" />
        <button className="btn" style={{ justifySelf: 'start' }} disabled={busy === 'pw'}>{busy === 'pw' ? 'Saving…' : 'Save password'}</button>
      </form>

      <div style={{ marginTop: 28, maxWidth: 520 }}>
        <div className="h3">Connected accounts</div>
        <div className="card row" style={{ marginTop: 12, padding: '12px 16px', justifyContent: 'space-between' }}>
          <span className="row"><Icon name="globe" />Google{google ? <span className="tiny muted">· {String(google.identity_data?.email ?? '')}</span> : null}</span>
          {google ? (
            <button className="btn sm ghost" disabled={identities.length < 2} title={identities.length < 2 ? 'Add a password first so you can still sign in' : undefined}
              onClick={async () => { const { error } = await supabase.auth.unlinkIdentity(google); if (error) toast(errMsg(error), true); else { toast('Google disconnected'); load(); } }}>Disconnect</button>
          ) : (
            <button className="btn sm" onClick={async () => { const { error } = await supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo: appUrl('settings') } }); if (error) toast(errMsg(error), true); }}>Connect</button>
          )}
        </div>
      </div>
    </section>
  );
}

function SecuritySection() {
  const { signOut, refresh } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [factors, setFactors] = useState<Factor[]>([]);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => supabase.auth.mfa.listFactors().then(({ data }) => setFactors(data?.totp.filter((f) => f.status === 'verified') ?? []));
  useEffect(() => { load(); }, []);

  const start = async () => {
    // Clear any half-finished enrolments first.
    const { data } = await supabase.auth.mfa.listFactors();
    await Promise.all((data?.all ?? []).filter((f) => f.status === 'unverified').map((f) => supabase.auth.mfa.unenroll({ factorId: f.id })));
    const { data: e, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toLocaleDateString()}` });
    if (error) return toast(errMsg(error), true);
    setEnroll({ id: e.id, qr: e.totp.qr_code, secret: e.totp.secret });
  };

  return (
    <section id="security">
      <h2>Security</h2>
      <div className="card" style={{ marginTop: 18, padding: 18, maxWidth: 520 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="h3 row" style={{ gap: 8 }}><Icon name="shield" />Two-factor authentication</div>
            <p className="small muted" style={{ marginTop: 6 }}>{factors.length ? 'On. You’ll be asked for a code from your authenticator app when you sign in.' : 'Add a second step to sign-in with an authenticator app such as 1Password, Google Authenticator or Authy.'}</p>
          </div>
          {factors.length ? (
            <button className="btn sm danger" onClick={async () => {
              if (!confirm('Turn off two-factor authentication?')) return;
              const { error } = await supabase.auth.mfa.unenroll({ factorId: factors[0].id });
              if (error) toast(/aal2/i.test(error.message) ? 'Sign in again with your code to change this.' : errMsg(error), true); else { toast('Two-factor authentication is off'); load(); refresh(); }
            }}>Turn off</button>
          ) : <button className="btn sm primary" onClick={start}>Set up</button>}
        </div>
      </div>

      <div className="card" style={{ marginTop: 12, padding: 18, maxWidth: 520 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><div className="h3">Sign out everywhere</div><p className="small muted" style={{ marginTop: 6 }}>Ends every session on every device, including this one.</p></div>
          <button className="btn sm" onClick={async () => { await signOut('global'); nav('/signin'); }}>Sign out all</button>
        </div>
      </div>

      {enroll && (
        <Modal title="Set up two-factor authentication" onClose={() => { supabase.auth.mfa.unenroll({ factorId: enroll.id }); setEnroll(null); }}
          footer={<><button className="btn ghost" onClick={() => { supabase.auth.mfa.unenroll({ factorId: enroll.id }); setEnroll(null); }}>Cancel</button>
            <button className="btn primary" disabled={busy || code.replace(/\s/g, '').length !== 6} onClick={async () => {
              setBusy(true);
              const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.replace(/\s/g, '') });
              setBusy(false);
              if (error) return toast('That code didn’t work. Try the next one.', true);
              toast('Two-factor authentication is on'); setEnroll(null); setCode(''); load(); refresh();
            }}>Turn on</button></>}>
          <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: 22, alignItems: 'start' }}>
            <img className="qr" src={enroll.qr} alt="QR code for your authenticator app" />
            <div className="stack" style={{ gap: 12 }}>
              <p className="small dim">1. Scan this code with your authenticator app.</p>
              <p className="tiny muted">Can’t scan? Enter this key: <code style={{ overflowWrap: 'anywhere', color: 'var(--ink)' }}>{enroll.secret}</code></p>
              <p className="small dim">2. Enter the 6-digit code it shows.</p>
              <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} style={{ fontSize: 22, letterSpacing: '0.25em', textAlign: 'center' }} aria-label="Six-digit code" />
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

const csvCell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function download(name: string, data: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function DataSection() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (kind: 'json' | 'csv') => {
    setBusy(true);
    try {
      const d = await exportMyData();
      if (kind === 'json') download('savepoint-export.json', JSON.stringify(d, null, 2), 'application/json');
      else {
        const rows = (d.logs as { game?: { name: string; year: number | null }; played_on: string | null; rating: number | null; liked: boolean; replay: boolean; platform: string | null; review: string | null; created_at: string }[])
          .map((l) => [l.game?.name, l.game?.year, l.played_on, l.rating != null ? l.rating / 2 : '', l.liked, l.replay, l.platform, l.review, l.created_at].map(csvCell).join(','));
        download('savepoint-diary.csv', ['Name,Year,Played on,Rating,Liked,Replay,Platform,Review,Logged at', ...rows].join('\n'), 'text/csv');
      }
      toast('Export ready');
    } catch (e) { toast(errMsg(e), true); } finally { setBusy(false); }
  };
  return (
    <>
    <section id="import">
      <h2>Import</h2>
      <p className="muted small">Add the games you own on Steam to your profile, sorted by how much you’ve played them.</p>
      <div className="row wrapx" style={{ marginTop: 18 }}>
        <Link to="/import" className="btn">Import from Steam</Link>
      </div>
    </section>
    <section id="data">
      <h2>Your data</h2>
      <p className="muted small">Download everything you’ve created on Savepoint.</p>
      <div className="row wrapx" style={{ marginTop: 18 }}>
        <button className="btn" disabled={busy} onClick={() => run('json')}><Icon name="download" />Everything (JSON)</button>
        <button className="btn" disabled={busy} onClick={() => run('csv')}><Icon name="download" />Diary (CSV)</button>
      </div>
    </section>
    </>
  );
}

function DangerSection() {
  const { profile, signOut } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  if (!profile) return null;
  return (
    <section id="delete">
      <h2>Delete account</h2>
      <p className="muted small" style={{ maxWidth: '56ch' }}>Permanently deletes your profile, diary, ratings, reviews, lists, replies and follows. This can’t be undone.</p>
      <button className="btn danger" style={{ marginTop: 16 }} onClick={() => setOpen(true)}>Delete my account</button>
      {open && (
        <Modal title="Delete your account?" onClose={() => setOpen(false)} footer={<>
          <button className="btn ghost" onClick={() => setOpen(false)}>Keep my account</button>
          <button className="btn primary" disabled={typed !== profile.username || busy} onClick={async () => {
            setBusy(true);
            const folder = profile.id;
            const { data: files } = await supabase.storage.from('avatars').list(folder);
            if (files?.length) await supabase.storage.from('avatars').remove(files.map((f) => `${folder}/${f.name}`));
            const { error } = await supabase.rpc('delete_account');
            if (error) { setBusy(false); return toast(errMsg(error), true); }
            await signOut().catch(() => {});
            toast('Your account has been deleted');
            nav('/', { replace: true });
          }}>{busy ? 'Deleting…' : 'Delete forever'}</button>
        </>}>
          <div className="modal-body stack">
            <p className="dim">Type <b>{profile.username}</b> to confirm.</p>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" aria-label="Type your username to confirm" />
          </div>
        </Modal>
      )}
    </section>
  );
}

const SECTIONS = [['profile', 'Profile'], ['account', 'Account'], ['security', 'Security'], ['import', 'Import'], ['data', 'Your data'], ['delete', 'Delete account']];

export default function Settings() {
  useTitle('Settings');
  const { profile } = useAuth();
  const [active, setActive] = useState('profile');
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id)), { rootMargin: '-30% 0px -60% 0px' });
    document.querySelectorAll('.settings section[id]').forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [profile]);
  if (!profile) return <Spinner />;
  return (
    <div className="wrap page">
      <h1 className="h1" style={{ marginBottom: 32 }}>Settings</h1>
      <div className="settings">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map(([id, l]) => <a key={id} href={`#${id}`} className={active === id ? 'active' : ''} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }}>{l}</a>)}
        </nav>
        <div>
          <ProfileSection />
          <AccountSection />
          <SecuritySection />
          <DataSection />
          <DangerSection />
        </div>
      </div>
    </div>
  );
}
