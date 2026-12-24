import { Link } from 'react-router';
import { Empty, useTitle } from '../components/ui';
import { Icon } from '../components/Icon';

export function About() {
  useTitle('About');
  return (
    <div className="wrap page narrow legal">
      <h1 className="h1">About Playlogue</h1>
      <p className="prose serif" style={{ marginTop: 20 }}>Playlogue is a social diary for video games. Keep a record of everything you play, say what you thought, keep track of what you want to play next, and find people whose taste you trust.</p>
      <h2>Every game</h2>
      <p>Game information comes from IGDB, a community-maintained database covering several hundred thousand titles across every platform, from current releases back to the earliest arcade and home computer games. New games are added by the IGDB community every day, so even small releases tend to show up quickly.</p>
      <h2>How recommendations work</h2>
      <p>Your “For you” page looks at the games you’ve liked, rated highly and pinned to your profile. It finds games that IGDB marks as similar, weighs genres and themes you return to, and adds what members with overlapping taste loved. Nothing you’ve already logged is suggested.</p>
      <h2>Security and privacy</h2>
      <p>Sign-in is handled by a dedicated authentication service: passwords are only ever stored as salted bcrypt hashes, new passwords are checked against known data breaches, and you can sign in with Google instead. Two-factor authentication is available in settings. Every piece of data is protected by database-level access rules, so only you can change what you create. You can export or permanently delete everything at any time. See the <Link to="/privacy" style={{ textDecoration: 'underline' }}>privacy policy</Link>.</p>
    </div>
  );
}

const UPDATED = '24 December 2026';
const CONTACT = 'https://github.com/playlogue/playlogue.github.io/issues';
const ext = { target: '_blank', rel: 'noopener noreferrer', style: { textDecoration: 'underline' } } as const;

export function Privacy() {
  useTitle('Privacy');
  return (
    <div className="wrap page narrow legal">
      <h1 className="h1">Privacy policy</h1>
      <p className="muted" style={{ marginTop: 8 }}>Last updated {UPDATED}. A plain-language account of what Playlogue stores, why, and what you can do about it.</p>
      <h2>Who we are</h2>
      <p>Playlogue is a free, non-commercial hobby project. It has no ads, no paid features and no investors. You can reach us through the <a href={CONTACT} {...ext}>project’s GitHub page</a>.</p>
      <h2>What we store</h2>
      <p><b>Account:</b> your email address, a username and your password, which is stored only as a salted hash. If you sign in with Google we receive your name, email address and profile picture from Google.</p>
      <p><b>Profile:</b> anything you choose to add, such as a display name, bio, avatar, favourite games and a linked Steam account.</p>
      <p><b>Activity:</b> games you mark, ratings, diary entries, reviews, lists, follows, likes, replies and any reports you send.</p>
      <p><b>Steam:</b> only if you connect it. We store your public Steam ID so your profile can link to it. When you import, we read your owned games and playtime from Steam to show you a preview. Only the games you choose to add are saved, as ordinary entries in your diary. We never see your Steam password.</p>
      <p>We collect only what the features above need. We don’t ask for your real name, birthday, location or phone number.</p>
      <h2>What is public</h2>
      <p>Your profile, ratings, diary, reviews, public lists, follows and linked Steam account are visible to anyone, including people without an account. Private lists are visible only to you. Your email address is never shown.</p>
      <h2>What we don’t do</h2>
      <p>No advertising, no analytics, no tracking pixels, and we don’t sell or share personal data with anyone for marketing.</p>
      <h2>Cookies and local storage</h2>
      <p>Playlogue uses no cookies of its own. Your browser keeps your sign-in session and your recent searches in local storage. That is strictly necessary for the site to work, so there is no consent banner. YouTube trailers load only when you press play, and YouTube’s privacy-enhanced mode then applies.</p>
      <h2>Services we rely on</h2>
      <p>These services process data only to run Playlogue:</p>
      <ul>
        <li><b>Supabase</b>: database, sign-in and file storage, hosted in the United States.</li>
        <li><b>GitHub Pages</b>: serves the website. Like any web host, it may log IP addresses for security.</li>
        <li><b>Brevo</b>: sends account emails such as sign-up confirmation and password resets.</li>
        <li><b>Google</b>: only if you choose to sign in with Google.</li>
        <li><b>Steam (Valve)</b>: only if you connect your Steam account.</li>
        <li><b>IGDB (Twitch)</b>: game information and images. Your browser loads images directly from IGDB.</li>
        <li><b>Have I Been Pwned</b>: checks new passwords against known breaches. Only the first five characters of a one-way hash leave your device, never the password.</li>
      </ul>
      <h2>How long we keep it</h2>
      <p>For as long as you have an account. When you delete your account, your profile and everything you created are deleted immediately. Encrypted database backups that may still contain them expire within days.</p>
      <h2>Your rights</h2>
      <p>Wherever you live, you can see, correct, download and delete your data yourself from Settings, at any time and without asking us. You can disconnect Steam whenever you like. If you live in the EU, the UK or California, these are also legal rights under the GDPR, UK GDPR and CCPA. For anything else, contact us through the <a href={CONTACT} {...ext}>project’s GitHub page</a>.</p>
      <h2>Children</h2>
      <p>Playlogue is not for children under 13, and we don’t knowingly collect their data. If you believe a child under 13 has an account, contact us and we will delete it.</p>
      <h2>Changes</h2>
      <p>If this policy changes in a way that matters, we will update the date above and post a note on the site.</p>
    </div>
  );
}

export function Terms() {
  useTitle('Terms');
  return (
    <div className="wrap page narrow legal">
      <h1 className="h1">Terms of use</h1>
      <p className="muted" style={{ marginTop: 8 }}>Last updated {UPDATED}. By using Playlogue you agree to these terms.</p>
      <h2>Who can use it</h2>
      <p>You must be 13 or older, and old enough under your local law to agree to these terms. Keep your password safe; you’re responsible for what happens on your account.</p>
      <h2>Be decent</h2>
      <p>Don’t post anything illegal, hateful, harassing, sexually explicit, or that reveals other people’s personal information. Mark spoilers. Don’t impersonate anyone, spam, post fake or paid reviews, scrape the site, or try to break or overload it.</p>
      <h2>Your content</h2>
      <p>You own what you write. By posting it, you let Playlogue store and display it on the site for as long as you keep it there. You can edit or delete it whenever you like. Only post what you have the right to post.</p>
      <h2>Moderation</h2>
      <p>Anyone can report a review, reply, list or profile. Content that breaks these terms may be removed, and accounts may be suspended or deleted.</p>
      <h2>Games, images and trademarks</h2>
      <p>Game information and images come from <a href="https://www.igdb.com" {...ext}>IGDB</a>. Cover art, screenshots, logos and trailers belong to their respective publishers and developers and appear here to identify the games. Playlogue isn’t affiliated with or endorsed by any of them. Steam and the Steam logo are trademarks of Valve Corporation. Playlogue isn’t affiliated with Valve.</p>
      <h2>Copyright complaints</h2>
      <p>If you believe something on Playlogue infringes your copyright, contact us through the <a href={CONTACT} {...ext}>project’s GitHub page</a> with the page address and a description of your work. We will review it and remove infringing material.</p>
      <h2>Ratings and scores</h2>
      <p>Critic and player scores are shown as published by IGDB. Playlogue scores are the averages of members’ ratings. None of them are endorsements by Playlogue.</p>
      <h2>No warranty</h2>
      <p>Playlogue is free and provided “as is”, without warranties of any kind. It may change, go offline or contain mistakes. To the extent the law allows, we aren’t liable for any loss arising from using it. Nothing in these terms limits rights you have under consumer law where you live.</p>
      <h2>Ending things</h2>
      <p>You can delete your account at any time from Settings. We may suspend accounts that break these terms.</p>
      <h2>Changes</h2>
      <p>We may update these terms. If a change matters, we will update the date above. Continuing to use Playlogue after that means you accept the new terms.</p>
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
      <div className="notice"><Icon name="settings" /><div><b>Playlogue isn’t connected to its backend yet.</b><p style={{ marginTop: 6 }}>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> and rebuild. See SETUP.md in the repository.</p></div></div>
    </div>
  );
}
