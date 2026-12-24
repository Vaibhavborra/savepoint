import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';
import { Avatar } from './ui';
import { Icon, Logo } from './Icon';
import { useOverlay } from './Overlays';

function UserMenu() {
  const { profile, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  if (!profile) return null;
  const u = `/u/${profile.username}`;
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="avatar-btn" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu">
        <Avatar p={profile} size={34} />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="who"><div style={{ fontWeight: 600 }} className="ellipsis">{profile.display_name || profile.username}</div><div className="tiny muted">@{profile.username}</div></div>
          <hr />
          <Link to={u}><Icon name="user" className="" />Profile</Link>
          <Link to={`${u}/games`}><Icon name="played" className="" />Games</Link>
          <Link to={`${u}/diary`}><Icon name="calendar" className="" />Diary</Link>
          <Link to={`${u}/reviews`}><Icon name="pen" className="" />Reviews</Link>
          <Link to={`${u}/backlog`}><Icon name="backlog" className="" />Backlog</Link>
          <Link to={`${u}/lists`}><Icon name="list" className="" />Lists</Link>
          <hr />
          <Link to="/import"><Icon name="download" className="" />Import from Steam</Link>
          <Link to="/settings"><Icon name="settings" className="" />Settings</Link>
          <button onClick={async () => { await signOut(); nav('/'); }}><Icon name="logout" className="" />Sign out</button>
        </div>
      )}
    </div>
  );
}

// Pages that open on full-bleed art let the nav float over it until you scroll.
function useOverArt() {
  const { pathname } = useLocation();
  const artPage = pathname === '/' || pathname.startsWith('/game/');
  const [top, setTop] = useState(true);
  useEffect(() => {
    if (!artPage) return;
    const h = () => setTop(window.scrollY < 24);
    h();
    window.addEventListener('scroll', h, { passive: true });
    return () => window.removeEventListener('scroll', h);
  }, [artPage]);
  return artPage && top;
}

export function Nav() {
  const { session, profile } = useAuth();
  const { openSearch, openPicker, openLog } = useOverlay();
  const nav = useNavigate();
  const over = useOverArt();
  return (
    <header className={`nav${over ? ' over' : ''}`}>
      <div className="wrap">
        <Link to="/" className="brand" aria-label="Playlogue home"><Logo />Playlogue</Link>
        <nav className="nav-links" aria-label="Main">
          <NavLink to="/games">Games</NavLink>
          <NavLink to="/lists">Lists</NavLink>
          <NavLink to="/members">Members</NavLink>
          {session && <NavLink to="/for-you">For you</NavLink>}
          {session && <NavLink to="/activity">Activity</NavLink>}
        </nav>
        <div className="nav-right">
          <button className="search-trigger" onClick={openSearch} aria-label="Search">
            <Icon name="search" /><span>Search games</span><kbd>/</kbd>
          </button>
          {session && profile ? (
            <>
              <button className="btn primary hide-sm" onClick={() => openPicker('Log a game', (g) => openLog(g))}><Icon name="plus" />Log</button>
              <UserMenu />
            </>
          ) : (
            <>
              <Link to="/signin" className="btn ghost hide-sm">Sign in</Link>
              <Link to="/signup" className="btn primary">Create account</Link>
            </>
          )}
        </div>
      </div>
      {session && profile && !profile.onboarded && (
        <OnboardNudge onGo={() => nav('/welcome')} />
      )}
    </header>
  );
}

function OnboardNudge({ onGo }: { onGo: () => void }) {
  const loc = useLocation();
  if (loc.pathname === '/welcome') return null;
  return (
    <div style={{ background: 'var(--accent-soft)', borderBottom: '1px solid var(--line)' }}>
      <div className="wrap row small" style={{ height: 40, justifyContent: 'center' }}>
        <span className="dim">Pick a username so friends can find you.</span>
        <button className="btn sm ghost" onClick={onGo}>Choose username</button>
      </div>
    </div>
  );
}

export function TabBar() {
  const { session, profile } = useAuth();
  const { openSearch, openPicker, openLog } = useOverlay();
  return (
    <nav className="tabbar" aria-label="Mobile">
      <NavLink to="/" end><Icon name="home" />Home</NavLink>
      <NavLink to="/games"><Icon name="grid" />Games</NavLink>
      <button onClick={openSearch}><Icon name="search" />Search</button>
      {session && profile ? (
        <>
          <button onClick={() => openPicker('Log a game', (g) => openLog(g))}><Icon name="plus" />Log</button>
          <NavLink to={`/u/${profile.username}`}><Icon name="user" />You</NavLink>
        </>
      ) : (
        <NavLink to="/signin"><Icon name="user" />Sign in</NavLink>
      )}
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="row" style={{ gap: 10 }}>
          <span className="brand" style={{ fontSize: 17 }}><Logo />Playlogue</span>
        </div>
        <nav aria-label="Footer">
          <Link to="/about">About</Link>
          <Link to="/games">Games</Link>
          <Link to="/lists">Lists</Link>
          <Link to="/members">Members</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </nav>
        <div className="tiny">Game data and images from <a href="https://www.igdb.com" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>IGDB</a>. Game art belongs to its publishers. Not affiliated with Valve or any publisher.</div>
      </div>
    </footer>
  );
}

export function Shell() {
  const loc = useLocation();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [loc.pathname]);
  return (
    <>
      <a href="#main" className="sr">Skip to content</a>
      <Nav />
      <main id="main"><Outlet /></main>
      <Footer />
      <TabBar />
    </>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { ready, session, needsMfa } = useAuth();
  const loc = useLocation();
  if (!ready) return null;
  if (!session) return <Navigate to={`/signin?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (needsMfa) return <Navigate to={`/auth/mfa?next=${encodeURIComponent(loc.pathname)}`} replace />;
  return <>{children}</>;
}
