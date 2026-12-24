# Savepoint setup

Savepoint is a static React site (hosted free on GitHub Pages) backed by Supabase (database, sign-in, file storage) and IGDB (game data). Every service here has a free tier that covers a site this size, so there's no monthly bill.

## 1. Create the accounts (about 10 minutes)

| Service | What to do | You'll need |
| --- | --- | --- |
| **Supabase**: supabase.com | New project (free plan). Pick a strong database password and the region closest to you. | Project ref and anon/publishable key (Project Settings > API) |
| **Twitch developer**: dev.twitch.tv/console | Turn on two-factor auth on your Twitch account (required), then Register Your Application: any name, OAuth redirect `http://localhost`, category *Website Integration*, client type *Confidential*. Click *New Secret*. | Client ID and Client Secret |
| **GitHub** | You already have it. | — |

## 2. Run the setup script

```powershell
cd C:\Users\borra\savepoint
.\setup.ps1
```

It creates the database tables and security rules, deploys the game-data function with your Twitch secret stored server-side, creates the GitHub repo, and turns on Pages. It opens your browser to sign in to Supabase and GitHub.

## 3. Finish sign-in settings in the Supabase dashboard

**Authentication > URL Configuration**
- Site URL: `https://<your-github-username>.github.io/savepoint/`
- Redirect URLs: `https://<your-github-username>.github.io/savepoint/**`

**Google sign-in** (Authentication > Sign In / Providers > Google)
1. In Google Cloud Console, create a project, then *APIs & Services > OAuth consent screen*: External, app name Savepoint, with your privacy page `…/savepoint/privacy`. Publish it.
2. *Credentials > Create credentials > OAuth client ID > Web application*. Authorised redirect URI: the **Callback URL** shown on the Supabase Google provider page (`https://<ref>.supabase.co/auth/v1/callback`).
3. Paste the Client ID and Client Secret into Supabase and enable Google.

**Recommended security settings**
- Authentication > Sign In / Providers > Email: keep *Confirm email* and *Secure email change* on.
- Authentication > Policies (or Sign In settings): minimum password length **10**.
- Authentication > Sign In / Providers: enable **Allow manual linking** (lets members connect Google to an existing account from Settings).
- Authentication > Multi-Factor: TOTP **enabled** (the default).
- Authentication > Rate Limits: the defaults are sensible.
- **Email delivery:** Supabase's built-in email only sends a few messages an hour and is meant for testing. For a public launch, add a free SMTP provider (for example Resend or Brevo) under Authentication > Emails > SMTP.

## What keeps it secure

- **Row Level Security on every table.** Anyone can read public data. Only the owner can write their own rows, and that's enforced by Postgres itself, not just the UI.
- **Column-level grants.** Clients can't touch counters, ids, timestamps or other people's data, even with hand-crafted API calls.
- **2FA enforced in the database.** Once a member turns on 2FA, the database refuses writes from any session that hasn't passed the second factor.
- **Rate limits per user** on every write (reviews, replies, lists, follows, likes, reports).
- **Strict Content Security Policy.** Scripts load only from the site itself. No inline scripts, no third-party trackers.
- **Server-side game-data gateway.** The Twitch secret lives only in Supabase. The function accepts a fixed set of validated actions, rejects unknown origins, rate-limits by IP and caches responses.
- **Passwords:** bcrypt via Supabase Auth, at least 10 characters, a strength meter, and a k-anonymity check against Have I Been Pwned (only 5 hash characters ever leave the browser). Changing your password signs out your other devices.
- **PKCE** for OAuth and email links, and an open-redirect-safe `next` parameter.
- **Privacy:** avatars are re-encoded in the browser (strips GPS/EXIF), YouTube embeds use the no-cookie domain, there's full data export, and account deletion actually deletes everything.
- **Moderation:** members can report reviews, replies, lists and profiles. Reports land in the `reports` table (see them in the Supabase table editor).

## Local development

```powershell
copy .env.example .env.local   # fill in the two Supabase values, set VITE_BASE=/
npm install
npm run dev
```

`VITE_MOCK=1 npm run dev` runs the UI with fictional games and no backend, for design work.

## Keeping it up

GitHub Pages is always on. Supabase pauses free projects after 7 days without traffic, so `.github/workflows/keepalive.yml` pings it daily.
