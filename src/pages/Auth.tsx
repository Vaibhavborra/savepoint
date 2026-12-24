import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { appUrl, supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { updateProfile, usernameFree } from '../lib/db';
import { errMsg } from '../lib/format';
import { card } from '../lib/igdb';
import { useHome } from './Home';
import { Cover, Spinner, useTitle } from '../components/ui';
import { Icon } from '../components/Icon';

// Only ever redirect to paths on this site (blocks open-redirect tricks like //evil.com).
export const safeNext = (n: string | null) => (n && /^\/(?![/\\])[\w\-./?=&%~+]*$/.test(n) ? n : '/');

function AuthLayout({ children }: { children: ReactNode }) {
  const home = useHome();
  const covers = [...(home.data?.top ?? []), ...(home.data?.trending ?? [])].map(card).slice(0, 48);
  return (
    <div className="auth">
      <div className="auth-art" aria-hidden="true">
        <div className="auth-wall">{covers.map((g) => <Cover key={g.id} id={g.cover} name="" size="cover_small" />)}</div>
        <div className="auth-quote">
          <p className="serif" style={{ fontSize: 30, lineHeight: 1.15, fontWeight: 600 }}>Your whole history with games, in one place.</p>
        </div>
      </div>
      <div className="auth-form">{children}</div>
    </div>
  );
}

function GoogleButton({ next, label }: { next: string; label: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <>
    <button type="button" className="btn lg block google-btn" disabled={busy} onClick={async () => {
      setBusy(true);
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appUrl(`auth/callback?next=${encodeURIComponent(next)}`) } });
      if (error) { toast(errMsg(error), true); setBusy(false); }
    }}>
      <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
      {label}
    </button>
    <p className="tiny muted" style={{ textAlign: "center", marginTop: -6 }}>By continuing with Google you confirm you’re 13 or older and agree to the <Link to="/terms" style={{ textDecoration: "underline" }}>terms</Link> and <Link to="/privacy" style={{ textDecoration: "underline" }}>privacy policy</Link>.</p>
    </>
  );
}

// ------------------------------------------------------------------ password checks
async function pwnedCount(pw: string) {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(pw));
  const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const r = await fetch(`https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' } });
  if (!r.ok) return 0;
  const line = (await r.text()).split('\n').find((l) => l.startsWith(hex.slice(5)));
  return line ? Number(line.split(':')[1]) : 0;
}
export function strength(pw: string) {
  let s = 0;
  if (pw.length >= 10) s++;
  if (pw.length >= 14) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return pw.length < 10 ? Math.min(s, 1) : s;
}
export function PasswordField({ value, onChange, label = 'Password', autoComplete = 'new-password' }: { value: string; onChange: (v: string) => void; label?: string; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  const s = strength(value);
  const colors = ['var(--accent)', 'var(--warn)', 'var(--warn)', 'var(--ok)', 'var(--ok)'];
  return (
    <label className="field">
      <span>{label}</span>
      <div style={{ position: 'relative' }}>
        <input className="input" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} required minLength={10} maxLength={72} autoComplete={autoComplete} style={{ paddingRight: 64 }} />
        <button type="button" className="btn ghost sm" style={{ position: 'absolute', right: 4, top: 6 }} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
      </div>
      {autoComplete === 'new-password' && (
        <>
          <div className="meter">{[0, 1, 2, 3].map((i) => <i key={i} style={{ background: value && i < Math.max(1, s) ? colors[s] : undefined }} />)}</div>
          <span className="hint">At least 10 characters. Longer is stronger; a short phrase works well.</span>
        </>
      )}
    </label>
  );
}
async function checkNewPassword(pw: string) {
  if (pw.length < 10) return 'Use at least 10 characters.';
  if (strength(pw) < 2) return 'That password is too easy to guess. Make it longer or mix in other characters.';
  try {
    const n = await pwnedCount(pw);
    if (n > 0) return `This password has appeared in ${n.toLocaleString()} data breaches. Please choose a different one.`;
  } catch { /* breach check is best-effort */ }
  return null;
}

// ------------------------------------------------------------------ sign in
export function SignIn() {
  useTitle('Sign in');
  const { session, needsMfa, ready, refresh } = useAuth();
  const [sp] = useSearchParams();
  const next = safeNext(sp.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [magic, setMagic] = useState(false);
  const [sent, setSent] = useState(false);
  if (ready && session && !needsMfa) return <Navigate to={next} replace />;
  if (ready && session && needsMfa) return <Navigate to={`/auth/mfa?next=${encodeURIComponent(next)}`} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    if (magic) {
      const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: appUrl(`auth/callback?next=${encodeURIComponent(next)}`) } });
      setBusy(false);
      // Same message either way so the form can't be used to probe which emails have accounts.
      if (error && !/not found|signups not allowed/i.test(error.message)) setError(errMsg(error)); else setSent(true);
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setError(/invalid/i.test(error.message) ? 'That email and password don’t match.' : /confirm/i.test(error.message) ? 'Please confirm your email first. Check your inbox for the link.' : errMsg(error));
    else await refresh(); // re-render redirects to `next`, or to the 2FA step if the account has it
  };

  return (
    <AuthLayout>
      <form onSubmit={submit}>
        <div><h1 className="h1">Welcome back</h1><p className="dim" style={{ marginTop: 6 }}>Sign in to log, rate and review.</p></div>
        <GoogleButton next={next} label="Continue with Google" />
        <div className="divider">or</div>
        {sent ? (
          <div className="notice"><Icon name="mail" /><span>If an account exists for <b>{email}</b>, a sign-in link is on its way. It expires in an hour.</span></div>
        ) : (
          <>
            <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} /></label>
            {!magic && <PasswordField value={password} onChange={setPassword} autoComplete="current-password" />}
            {error && <p className="error-text" role="alert">{error}</p>}
            <button className="btn primary lg block" disabled={busy}>{busy ? 'Signing in…' : magic ? 'Email me a sign-in link' : 'Sign in'}</button>
            <div className="row small" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="like-btn" onClick={() => { setMagic(!magic); setError(''); }}>{magic ? 'Use a password instead' : 'Email me a link instead'}</button>
              <Link to="/auth/forgot" className="muted">Forgot password?</Link>
            </div>
          </>
        )}
        <p className="small muted" style={{ textAlign: 'center' }}>New here? <Link to={`/signup${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} style={{ color: 'var(--ink)', textDecoration: 'underline' }}>Create an account</Link></p>
      </form>
    </AuthLayout>
  );
}

// ------------------------------------------------------------------ sign up
export function SignUp() {
  useTitle('Create account');
  const { session, ready } = useAuth();
  const [sp] = useSearchParams();
  const next = safeNext(sp.get('next'));
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const u = username.toLowerCase();
  const valid = /^[a-z0-9_]{3,20}$/.test(u);
  const free = useQuery({ queryKey: ['username-free', u], queryFn: () => usernameFree(u), enabled: valid, staleTime: 30_000 });
  if (ready && session) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!valid) return setError('Usernames are 3–20 lowercase letters, numbers or underscores.');
    if (free.data === false) return setError('That username is taken.');
    setBusy(true);
    const problem = await checkNewPassword(password);
    if (problem) { setBusy(false); return setError(problem); }
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { username: u }, emailRedirectTo: appUrl(`auth/callback?next=${encodeURIComponent(next)}`) } });
    setBusy(false);
    if (error) return setError(errMsg(error));
    if (!data.session) setDone(true);
  };

  if (done) {
    return (
      <AuthLayout>
        <div className="form">
          <Icon name="mail" className="" />
          <h1 className="h1">Check your email</h1>
          <p className="dim">We sent a confirmation link to <b>{email}</b>. Open it on this device to finish creating your account.</p>
          <p className="small muted">Nothing there? Check spam, or <button className="like-btn" style={{ textDecoration: 'underline' }} onClick={async () => { await supabase.auth.resend({ type: 'signup', email }); }}>send it again</button>.</p>
        </div>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout>
      <form onSubmit={submit}>
        <div><h1 className="h1">Create your account</h1><p className="dim" style={{ marginTop: 6 }}>Free forever. Takes a minute.</p></div>
        <GoogleButton next="/welcome" label="Sign up with Google" />
        <div className="divider">or with email</div>
        <label className="field">
          <span>Username</span>
          <input className="input" required value={username} maxLength={20} autoComplete="username" onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} />
          <span className="hint" style={valid && free.data === false ? { color: 'var(--accent-2)' } : valid && free.data ? { color: 'var(--ok)' } : undefined}>
            {!username ? 'Lowercase letters, numbers and underscores.' : !valid ? '3–20 characters.' : free.isFetching ? 'Checking…' : free.data ? `playlogue/u/${u} is yours` : 'That username is taken.'}
          </span>
        </label>
        <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} /></label>
        <PasswordField value={password} onChange={setPassword} />
        <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} required /><span>I’m 13 or older and I agree to the <Link to="/terms" style={{ textDecoration: 'underline' }}>terms</Link> and <Link to="/privacy" style={{ textDecoration: 'underline' }}>privacy policy</Link>.</span></label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="btn primary lg block" disabled={busy || !agree}>{busy ? 'Creating account…' : 'Create account'}</button>
        <p className="small muted" style={{ textAlign: 'center' }}>Already a member? <Link to="/signin" style={{ color: 'var(--ink)', textDecoration: 'underline' }}>Sign in</Link></p>
      </form>
    </AuthLayout>
  );
}

// ------------------------------------------------------------------ forgot / reset
export function Forgot() {
  useTitle('Reset password');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <AuthLayout>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        await supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl('auth/reset') });
        setBusy(false); setSent(true);
      }}>
        <div><h1 className="h1">Reset your password</h1><p className="dim" style={{ marginTop: 6 }}>We’ll email you a secure link to choose a new one.</p></div>
        {sent ? <div className="notice"><Icon name="mail" /><span>If an account exists for <b>{email}</b>, a reset link is on its way. It expires in an hour.</span></div> : (
          <>
            <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} /></label>
            <button className="btn primary lg block" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          </>
        )}
        <Link to="/signin" className="small muted" style={{ textAlign: 'center' }}>Back to sign in</Link>
      </form>
    </AuthLayout>
  );
}

export function ResetPassword() {
  useTitle('Choose a new password');
  const { session, ready } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!ready) return <Spinner />;
  if (!session) return <AuthLayout><div className="form"><h1 className="h1">Link expired</h1><p className="dim">This reset link is invalid or has expired.</p><Link to="/auth/forgot" className="btn primary lg">Request a new link</Link></div></AuthLayout>;
  return (
    <AuthLayout>
      <form onSubmit={async (e) => {
        e.preventDefault(); setError(''); setBusy(true);
        const problem = await checkNewPassword(pw);
        if (problem) { setBusy(false); return setError(problem); }
        const { error } = await supabase.auth.updateUser({ password: pw });
        setBusy(false);
        if (error) return setError(errMsg(error));
        // Sign out every other device that might have the old password.
        await supabase.auth.signOut({ scope: 'others' });
        toast('Password updated');
        nav('/', { replace: true });
      }}>
        <div><h1 className="h1">Choose a new password</h1></div>
        <PasswordField value={pw} onChange={setPw} label="New password" />
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="btn primary lg block" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</button>
      </form>
    </AuthLayout>
  );
}

// ------------------------------------------------------------------ OAuth / email-link callback
export function Callback() {
  const { ready, session, profile, needsMfa } = useAuth();
  const [sp] = useSearchParams();
  const next = safeNext(sp.get('next'));
  const err = sp.get('error_description');
  const [waited, setWaited] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWaited(true), 6000); return () => clearTimeout(t); }, []);
  if (err) return <AuthLayout><div className="form"><h1 className="h1">Sign-in didn’t work</h1><p className="dim">{err.slice(0, 200)}</p><Link to="/signin" className="btn primary lg">Try again</Link></div></AuthLayout>;
  if (ready && session && needsMfa) return <Navigate to={`/auth/mfa?next=${encodeURIComponent(next)}`} replace />;
  if (ready && session && profile) return <Navigate to={profile.onboarded ? next : `/welcome?next=${encodeURIComponent(next)}`} replace />;
  if (waited && ready && !session) return <Navigate to="/signin" replace />;
  return <Spinner />;
}

// ------------------------------------------------------------------ two-factor challenge
export function Mfa() {
  useTitle('Two-factor authentication');
  const { session, needsMfa, ready, refresh, profile, signOut } = useAuth();
  const [sp] = useSearchParams();
  const next = safeNext(sp.get('next'));
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!ready) return <Spinner />;
  if (!session) return <Navigate to="/signin" replace />;
  if (!needsMfa) return <Navigate to={profile && !profile.onboarded ? `/welcome?next=${encodeURIComponent(next)}` : next} replace />;
  return (
    <AuthLayout>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError('');
        const { data: f } = await supabase.auth.mfa.listFactors();
        const factor = f?.totp.find((x) => x.status === 'verified');
        if (!factor) { setBusy(false); return setError('No authenticator is set up on this account.'); }
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.replace(/\s/g, '') });
        setBusy(false);
        if (error) return setError('That code didn’t work. Codes change every 30 seconds.');
        await refresh();
        nav(next, { replace: true });
      }}>
        <div><Icon name="shield" /><h1 className="h1" style={{ marginTop: 10 }}>Enter your code</h1><p className="dim" style={{ marginTop: 6 }}>Open your authenticator app and enter the 6-digit code for Playlogue.</p></div>
        <input className="input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required value={code} onChange={(e) => setCode(e.target.value)} style={{ fontSize: 26, letterSpacing: '0.3em', textAlign: 'center' }} autoFocus aria-label="Six-digit code" />
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="btn primary lg block" disabled={busy}>{busy ? 'Checking…' : 'Verify'}</button>
        <button type="button" className="btn ghost" onClick={async () => { await signOut(); nav('/'); }}>Cancel and sign out</button>
      </form>
    </AuthLayout>
  );
}

// ------------------------------------------------------------------ onboarding
export function Welcome() {
  useTitle('Welcome');
  const { profile, refresh } = useAuth();
  const [sp] = useSearchParams();
  const next = safeNext(sp.get('next'));
  const nav = useNavigate();
  const [username, setUsername] = useState(profile?.username ?? '');
  const [display, setDisplay] = useState(profile?.display_name ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (profile) { setUsername(profile.username); setDisplay(profile.display_name ?? ''); } }, [profile]);
  const u = username.toLowerCase();
  const valid = /^[a-z0-9_]{3,20}$/.test(u);
  const free = useQuery({ queryKey: ['username-free', u], queryFn: () => usernameFree(u), enabled: valid && u !== profile?.username });
  if (!profile) return <Spinner />;
  const ok = valid && (u === profile.username || free.data === true);
  return (
    <div className="wrap page narrow" style={{ maxWidth: 520 }}>
      <form className="stack" style={{ gap: 20 }} onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError('');
        try {
          await updateProfile({ username: u, display_name: display.trim() || null, onboarded: true });
          await refresh();
          nav(next === '/welcome' ? '/' : next, { replace: true });
        } catch (er) { setError(errMsg(er)); } finally { setBusy(false); }
      }}>
        <div><h1 className="h1">Welcome to Playlogue</h1><p className="dim" style={{ marginTop: 8 }}>Choose how you’ll appear to other members. You can change this later.</p></div>
        <label className="field">
          <span>Username</span>
          <input className="input" required value={username} maxLength={20} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} />
          <span className="hint">{!valid ? '3–20 lowercase letters, numbers or underscores.' : u === profile.username ? 'Your profile lives at /u/' + u : free.isFetching ? 'Checking…' : free.data ? 'Available' : 'That username is taken.'}</span>
        </label>
        <label className="field"><span>Display name</span><input className="input" value={display} maxLength={40} onChange={(e) => setDisplay(e.target.value)} placeholder="Optional" /></label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="btn primary lg" disabled={!ok || busy}>{busy ? 'Saving…' : 'Continue'}</button>
      </form>
    </div>
  );
}
