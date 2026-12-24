import { Link } from 'react-router';
import { Empty, useTitle } from '../components/ui';
import { Icon } from '../components/Icon';

export function About() {
  useTitle('About');
  return (
    <div className="wrap page narrow legal">
      <h1 className="h1">About Savepoint</h1>
      <p className="prose serif" style={{ marginTop: 20 }}>Savepoint is a social diary for video games. Keep a record of everything you play, say what you thought, keep track of what you want to play next, and find people whose taste you trust.</p>
      <h2>Every game</h2>
      <p>Game information comes from IGDB, a community-maintained database covering several hundred thousand titles across every platform, from current releases back to the earliest arcade and home computer games. If a game exists, it should be here.</p>
      <h2>How recommendations work</h2>
      <p>Your “For you” page looks at the games you’ve liked, rated highly and pinned to your profile. It finds games that IGDB marks as similar, weighs genres and themes you return to, and adds what members with overlapping taste loved. Nothing you’ve already logged is suggested.</p>
      <h2>Security and privacy</h2>
      <p>Sign-in is handled by a dedicated authentication service: passwords are only ever stored as salted bcrypt hashes, new passwords are checked against known data breaches, and you can sign in with Google instead. Two-factor authentication is available in settings. Every piece of data is protected by database-level access rules, so only you can change what you create. You can export or permanently delete everything at any time. See the <Link to="/privacy" style={{ textDecoration: 'underline' }}>privacy policy</Link>.</p>
    </div>
  );
}

export function Privacy() {
  useTitle('Privacy');
  return (
    <div className="wrap page narrow legal">
      <h1 className="h1">Privacy policy</h1>
      <p className="muted" style={{ marginTop: 8 }}>Plain-language summary of what Savepoint stores and why.</p>
      <h2>What we store</h2>
      <p>Your email address and sign-in details (held by our authentication provider), the profile details you choose to add, and the activity you create: games you mark, ratings, diary entries, reviews, lists, follows, likes and replies. If you sign in with Google we receive your name, email and profile picture from Google.</p>
      <h2>What is public</h2>
      <p>Your profile, ratings, diary, reviews, public lists and follows are visible to anyone, including people without an account. Private lists are visible only to you. Your email address is never shown.</p>
      <h2>What we don’t do</h2>
      <p>No advertising, no tracking pixels, no selling or sharing of personal data. The site sets no analytics cookies; your browser stores only your sign-in session.</p>
      <h2>Third parties</h2>
      <p>Game data and images are loaded from IGDB. Trailers are embedded from YouTube’s privacy-enhanced domain and load only when you view a game. When you choose a new password, its first five hash characters are checked against the Have I Been Pwned breach database; your password itself never leaves your device.</p>
      <h2>Your controls</h2>
      <p>From Settings you can edit everything, download a full copy of your data, and permanently delete your account, which removes your profile and everything you created.</p>
    </div>
  );
}

export function Terms() {
  useTitle('Terms');
  return (
    <div className="wrap page narrow legal">
      <h1 className="h1">Terms of use</h1>
      <h2>Be decent</h2>
      <p>Don’t post anything illegal, hateful, harassing, sexually explicit, or that reveals other people’s personal information. Mark spoilers. Don’t impersonate anyone, spam, or try to break or overload the service.</p>
      <h2>Your content</h2>
      <p>You own what you write. By posting it publicly you let Savepoint display it on the site. You can delete it whenever you like.</p>
      <h2>Moderation</h2>
      <p>Anyone can report a review, reply, list or profile. Content that breaks these terms may be removed and accounts may be suspended.</p>
      <h2>No warranty</h2>
      <p>Savepoint is provided as is. Game information comes from IGDB and may contain mistakes.</p>
    </div>
  );
}

export function NotFound() {
  useTitle('Not found');
  return (
    <div className="wrap page">
      <Empty icon="alert" title="This page doesn’t exist">
        The link may be broken or the page may have moved. <Link to="/" style={{ textDecoration: 'underline' }}>Go home</Link>.
      </Empty>
    </div>
  );
}

export function Setup() {
  return (
    <div className="wrap page narrow">
      <div className="notice"><Icon name="settings" /><div><b>Savepoint isn’t connected to its backend yet.</b><p style={{ marginTop: 6 }}>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> and rebuild. See SETUP.md in the repository.</p></div></div>
    </div>
  );
}
