<div align="center">

<img src="public/favicon.svg" width="56" alt="" />

# Playlogue

**A social diary for video games.**
Log every game you play, rate and review it, and find your next favourite.

### [playlogue.github.io](https://playlogue.github.io)

<img src="docs/home.jpg" alt="Playlogue home page with a rotating showcase of trending games" width="100%" />

</div>

## What it does

- **Every game, including the niche ones.** Hundreds of thousands of titles from IGDB, with search, filters by genre, platform and year, and pages for each game.
- **Log, rate and review.** Half-star ratings, a diary of when you played, replays, likes and one review per game per account.
- **Scores side by side.** Each game shows its critic score and player score from around the web next to the Playlogue members' average and how many times it has been logged.
- **Your profile.** Pin your top four, keep a backlog, build ranked lists, and follow other members.
- **Steam import.** Sign in through Steam and bring in your whole library, sorted by playtime into played, playing and backlog. Your profile gets a verified Steam link.
- **Recommendations** based on the games you've liked.
- **Trending that means trending.** The front page ranks games released in the last few months by how many people are playing, visiting and waiting for them, not by all-time popularity.
- **Colour from the art.** Every page takes its accent colour from the cover art on screen.

<p align="center">
  <img src="docs/game.jpg" alt="A game page with critic, player and member scores" width="72%" />
  &nbsp;
  <img src="docs/mobile.jpg" alt="Playlogue on a phone" width="22%" />
</p>

## Security

- Postgres row-level security on every table, with explicit column-level grants. Nothing is readable or writable unless a policy allows it.
- Email, Google and Steam sign-in. Optional two-factor authentication (TOTP), enforced in the database for accounts that turn it on.
- Rate limits on writes, enforced by database triggers.
- A strict Content-Security-Policy, with no inline scripts and an allowlist of image hosts.
- Steam ownership is verified server-side with Steam's OpenID check, so nobody can link an account that isn't theirs.
- API keys stay on the server. The browser only ever talks to the public, policy-guarded endpoints.

## How it's built

| Layer | Tech |
| --- | --- |
| Front end | React 19, TypeScript, Vite, React Router, TanStack Query |
| Database and auth | Supabase: Postgres, Auth, Storage |
| Game data | IGDB through a Deno edge function with a database-backed cache |
| Hosting | GitHub Pages, deployed by GitHub Actions on every push |

Everything runs on free tiers. A daily GitHub Action keeps the backend awake.

## Running it yourself

See [SETUP.md](SETUP.md).
