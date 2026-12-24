// Playlogue game-data gateway.
// The browser never talks to IGDB directly and never sees the Twitch secret.
// Only a fixed set of actions with validated parameters is accepted; IGDB query text is built here.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const CLIENT_ID = Deno.env.get('TWITCH_CLIENT_ID') ?? '';
const CLIENT_SECRET = Deno.env.get('TWITCH_CLIENT_SECRET') ?? '';
const STEAM_KEY = Deno.env.get('STEAM_API_KEY') ?? '';
const ALLOWED = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// ------------------------------------------------------------------ helpers
const LITE = 'name,slug,cover.image_id,first_release_date,total_rating,total_rating_count';
const FULL = [
  LITE, 'summary', 'storyline', 'genres.name', 'genres.id', 'themes.name', 'game_modes.name',
  'player_perspectives.name', 'platforms.name', 'platforms.abbreviation', 'platforms.id',
  'involved_companies.company.name', 'involved_companies.developer', 'involved_companies.publisher',
  'screenshots.image_id', 'artworks.image_id', 'artworks.artwork_type', 'videos.video_id', 'videos.name',
  'similar_games.name', 'similar_games.slug', 'similar_games.cover.image_id', 'similar_games.first_release_date',
  'franchises.name', 'collections.name', 'parent_game.name', 'parent_game.slug',
  'aggregated_rating', 'aggregated_rating_count', 'rating', 'rating_count', 'alternative_names.name',
].join(',');

class BadRequest extends Error {}
const now = () => Math.floor(Date.now() / 1000);

function cors(origin: string | null) {
  const allow = ALLOWED.length === 0 ? '*' : origin && ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
  };
}

// Best-effort per-IP limiter (per isolate). The cache absorbs most traffic.
const hits = new Map<string, { n: number; t: number }>();
function limited(ip: string) {
  const t = Date.now();
  const h = hits.get(ip);
  if (!h || t - h.t > 60_000) { hits.set(ip, { n: 1, t }); return false; }
  h.n++;
  if (hits.size > 5000) hits.clear();
  return h.n > 120;
}

const int = (v: unknown, min: number, max: number, fallback?: number) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) {
    if (fallback !== undefined) return fallback;
    throw new BadRequest('Invalid number');
  }
  return n;
};
const ids = (v: unknown, max: number) => {
  if (!Array.isArray(v) || v.length > max) throw new BadRequest('Invalid id list');
  return [...new Set(v.map((x) => int(x, 1, 1e9)))];
};
// Apicalypse strings are double-quoted; strip anything that could break out of them.
const clean = (s: unknown, max: number) => {
  if (typeof s !== 'string') throw new BadRequest('Invalid text');
  const t = s.normalize('NFKC').replace(/["\\;\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > max) throw new BadRequest('Invalid text');
  return t;
};

// ------------------------------------------------------------------ IGDB access
let token: { value: string; exp: number } | null = null;
async function twitchToken() {
  if (token && token.exp > now() + 60) return token.value;
  const { data } = await db.from('igdb_cache').select('data').eq('key', 'twitch_token').gt('expires_at', new Date().toISOString()).maybeSingle();
  if (data?.data?.value) { token = data.data; return token!.value; }
  const r = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'client_credentials' }),
  });
  if (!r.ok) throw new Error(`Twitch auth failed (${r.status})`);
  const j = await r.json();
  token = { value: j.access_token, exp: now() + j.expires_in };
  await db.from('igdb_cache').upsert({ key: 'twitch_token', data: token, expires_at: new Date((token.exp - 300) * 1000).toISOString() });
  return token.value;
}

let active = 0;
const queue: (() => void)[] = [];
async function slot() {
  if (active < 4) { active++; return; }
  await new Promise<void>((res) => queue.push(res));
  active++;
}
function release() { active--; queue.shift()?.(); }

async function call(endpoint: string, body: string) {
  await slot();
  try {
    return await fetch(`https://api.igdb.com/v4/${endpoint}`, {
      method: 'POST',
      headers: { 'Client-ID': CLIENT_ID, Authorization: `Bearer ${await twitchToken()}`, Accept: 'application/json' },
      body,
    });
  } finally {
    release();
  }
}

async function igdb(endpoint: string, body: string): Promise<any[]> {
  let r = await call(endpoint, body);
  if (r.status === 401) {
    token = null;
    await db.from('igdb_cache').delete().eq('key', 'twitch_token');
    r = await call(endpoint, body);
  } else if (r.status === 429) {
    await new Promise((s) => setTimeout(s, 700));
    r = await call(endpoint, body);
  }
  if (!r.ok) throw new Error(`IGDB ${endpoint} ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return await r.json();
}

// Main games only (no DLC, bundles, ports) with a fallback for older field names.
async function mainGames(where: string, rest: string, fields = LITE) {
  const variants = ['game_type = (0,4,8,9,10)', 'category = (0,4,8,9,10)', ''];
  let last: unknown;
  for (const v of variants) {
    const w = [where, v, 'version_parent = null'].filter(Boolean).join(' & ');
    try { return await igdb('games', `fields ${fields}; where ${w}; ${rest}`); } catch (e) { last = e; }
  }
  throw last;
}

// Keep a small snapshot of every game we hand out, so members can log it and lists render without IGDB.
async function remember(games: any[]) {
  const rows = new Map<number, any>();
  const add = (g: any) => {
    if (!g?.id || !g.name || !g.slug) return;
    rows.set(g.id, {
      id: g.id, slug: g.slug, name: String(g.name).slice(0, 300), cover_id: g.cover?.image_id ?? null,
      year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
      updated_at: new Date().toISOString(),
    });
  };
  for (const g of games) { add(g); (g.similar_games ?? []).forEach(add); if (g.parent_game) add(g.parent_game); }
  if (rows.size) await db.from('games').upsert([...rows.values()]);
}

async function byIds(list: number[]) {
  if (!list.length) return [];
  const out = await igdb('games', `fields ${LITE}; where id = (${list.join(',')}); limit ${list.length};`);
  const order = new Map(list.map((id, i) => [id, i]));
  return out.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

const YEAR = 365 * 86400;
function filters(p: any) {
  const f: string[] = ['cover != null'];
  if (p.genre != null) f.push(`genres = (${int(p.genre, 1, 100000)})`);
  if (p.platform != null) f.push(`platforms = (${int(p.platform, 1, 100000)})`);
  if (p.year != null) {
    const y = int(p.year, 1950, 2100);
    f.push(`first_release_date >= ${Date.UTC(y, 0, 1) / 1000} & first_release_date < ${Date.UTC(y + 1, 0, 1) / 1000}`);
  } else if (p.decade != null) {
    const d = int(p.decade, 1950, 2100);
    f.push(`first_release_date >= ${Date.UTC(d, 0, 1) / 1000} & first_release_date < ${Date.UTC(d + 10, 0, 1) / 1000}`);
  }
  return f;
}

// "Trending this week": recent releases (last ~100 days) ranked by what people are doing with them
// right now: IGDB's playing, page-visit and want-to-play signals plus hype, decayed by age so the
// list keeps moving. All-time giants never qualify because they are not new.
async function trendingNow(): Promise<any[]> {
  const t = now();
  const cand = await mainGames(
    `first_release_date > ${t - 100 * 86400} & first_release_date < ${t} & cover != null & (hypes > 0 | total_rating_count > 0)`,
    'sort hypes desc; limit 200;', LITE + ',hypes');
  if (!cand.length) return [];
  const pop = await igdb('popularity_primitives',
    `fields game_id,popularity_type,value; where game_id = (${cand.map((g) => g.id).join(',')}) & popularity_type = (1,2,3); limit 500;`).catch(() => []);
  const sig: Record<string, Map<number, number>> = { 1: new Map(), 2: new Map(), 3: new Map(), h: new Map() };
  for (const r of pop) sig[r.popularity_type]?.set(r.game_id, r.value);
  for (const g of cand) if (g.hypes) sig.h.set(g.id, g.hypes);
  // Percentile within the candidate pool, so one huge number can't drown everything else.
  const pct = (m: Map<number, number>) => {
    const out = new Map<number, number>();
    [...m.entries()].sort((a, b) => a[1] - b[1]).forEach(([id], i, arr) => out.set(id, (i + 1) / arr.length));
    return out;
  };
  const P = { 1: pct(sig[1]), 2: pct(sig[2]), 3: pct(sig[3]), h: pct(sig.h) };
  const scored = cand.map((g) => {
    const age = (t - g.first_release_date) / 86400;
    const coverage = [1, 2, 3].filter((k) => sig[k].has(g.id)).length;
    const base = 0.3 * (P[3].get(g.id) ?? 0) + 0.2 * (P[1].get(g.id) ?? 0) + 0.2 * (P[2].get(g.id) ?? 0) + 0.3 * (P.h.get(g.id) ?? 0);
    return { g, score: base * Math.pow(0.5, age / 75) * (coverage >= 2 ? 1 : 0.6) };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.map(({ g }) => { const { hypes: _h, ...rest } = g; return rest; });
}

// Showcase for the home page: the hottest new games that have clean key art (no baked-in logo),
// paired with their transparent logo when IGDB has one. Order rotates daily.
async function featured(trending: any[]) {
  const pool = trending.slice(0, 16);
  if (!pool.length) return [];
  const art = await igdb('artworks',
    `fields game,artwork_type,image_id,width,height; where game = (${pool.map((g) => g.id).join(',')}) & artwork_type = (2,5,7) & width >= 1000; limit 300;`).catch(() => []);
  const by = new Map<number, { key?: any; logo?: any }>();
  for (const a of art) {
    const e = by.get(a.game) ?? {};
    if (a.artwork_type === 2 && a.width >= 1600 && a.width / a.height >= 1.3 && a.width / a.height <= 2.6) {
      if (!e.key || a.width > e.key.width) e.key = a;
    } else if (a.artwork_type === 5 || a.artwork_type === 7) {
      if (!e.logo || (a.artwork_type === 5 && e.logo.artwork_type !== 5)) e.logo = a;
    }
    by.set(a.game, e);
  }
  const picks = pool.filter((g) => by.get(g.id)?.key).slice(0, 7);
  if (!picks.length) return [];
  const detail = await igdb('games',
    `fields genres.name,platforms.abbreviation,involved_companies.company.name,involved_companies.developer; where id = (${picks.map((g) => g.id).join(',')}); limit 10;`).catch(() => []);
  const info = new Map(detail.map((d) => [d.id, d]));
  const day = Math.floor(now() / 86400);
  const out = picks.map((g) => {
    const d: any = info.get(g.id) ?? {};
    const dev = (d.involved_companies ?? []).find((c: any) => c.developer)?.company?.name ?? null;
    return {
      game: g,
      art: by.get(g.id)!.key.image_id,
      logo: by.get(g.id)!.logo?.image_id ?? null,
      genres: (d.genres ?? []).slice(0, 2).map((x: any) => x.name),
      platforms: (d.platforms ?? []).map((x: any) => x.abbreviation).filter(Boolean).slice(0, 5),
      developer: dev,
    };
  });
  const k = day % out.length;
  return [...out.slice(k), ...out.slice(0, k)];
}

async function browse(p: any) {
  const sort = ['trending', 'popular', 'top', 'new', 'upcoming', 'name'].includes(p.sort) ? p.sort : 'popular';
  const page = int(p.page ?? 0, 0, 200);
  const limit = 36;
  const offset = page * limit;
  const f = filters(p);
  const narrowed = f.length > 1;

  if (sort === 'trending' && !narrowed) {
    try {
      const list = (await trendingNow()).slice(offset, offset + limit);
      if (list.length || offset > 0) return list;
    } catch { /* fall through to the simpler rating-count trending */ }
  }
  const t = now();
  switch (sort) {
    case 'trending':
      return mainGames([...f, `first_release_date > ${t - YEAR}`, `first_release_date < ${t}`, 'total_rating_count > 2'].join(' & '),
        `sort total_rating_count desc; limit ${limit}; offset ${offset};`);
    case 'top':
      return mainGames([...f, `total_rating_count >= ${narrowed ? 25 : 150}`].join(' & '), `sort total_rating desc; limit ${limit}; offset ${offset};`);
    case 'new':
      return mainGames([...f, `first_release_date < ${t}`, `first_release_date > ${t - YEAR}`, '(hypes > 2 | total_rating_count > 2)'].join(' & '),
        `sort first_release_date desc; limit ${limit}; offset ${offset};`);
    case 'upcoming':
      return mainGames([...f, `first_release_date > ${t}`].join(' & '), `sort hypes desc; limit ${limit}; offset ${offset};`);
    case 'name':
      return mainGames([...f, 'total_rating_count > 0'].join(' & '), `sort name asc; limit ${limit}; offset ${offset};`);
    default:
      return mainGames([...f, 'total_rating_count > 0'].join(' & '), `sort total_rating_count desc; limit ${limit}; offset ${offset};`);
  }
}

// Content-based recommendations: games IGDB marks as similar to the ones you love,
// weighted by how much you love them, then boosted by shared genres/themes and quality.
async function recommend(p: any) {
  if (!Array.isArray(p.seeds) || p.seeds.length > 60) throw new BadRequest('Invalid seeds');
  const seeds = p.seeds.map((s: any) => ({ id: int(s?.id, 1, 1e9), w: Math.min(Math.max(Number(s?.w) || 1, 0.1), 5) }));
  const exclude = new Set(ids(p.exclude ?? [], 3000));
  if (!seeds.length) return { items: [] };
  const seedGames = await igdb('games', `fields name,slug,cover.image_id,genres,themes,similar_games,franchises; where id = (${seeds.map((s: any) => s.id).join(',')}); limit 60;`);
  const weight = new Map(seeds.map((s: any) => [s.id, s.w]));
  const genreW = new Map<number, number>(), themeW = new Map<number, number>();
  const cand = new Map<number, { score: number; because: Set<number> }>();
  for (const g of seedGames) {
    const w = weight.get(g.id) ?? 1;
    (g.genres ?? []).forEach((x: number) => genreW.set(x, (genreW.get(x) ?? 0) + w));
    (g.themes ?? []).forEach((x: number) => themeW.set(x, (themeW.get(x) ?? 0) + w));
    for (const s of g.similar_games ?? []) {
      if (exclude.has(s) || weight.has(s)) continue;
      const c = cand.get(s) ?? { score: 0, because: new Set<number>() };
      c.score += 3 * w; c.because.add(g.id); cand.set(s, c);
    }
  }
  // Broaden with highly rated games that match the member's strongest genres and themes.
  const topGenres = [...genreW.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
  const topThemes = [...themeW.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
  if (topGenres.length) {
    const extra = await mainGames(
      [`genres = (${topGenres.join(',')})`, topThemes.length ? `themes = (${topThemes.join(',')})` : '', 'total_rating_count >= 40', 'cover != null'].filter(Boolean).join(' & '),
      'sort total_rating desc; limit 60;').catch(() => []);
    for (const g of extra) if (!exclude.has(g.id) && !weight.has(g.id) && !cand.has(g.id)) cand.set(g.id, { score: 1, because: new Set() });
  }
  const pool = [...cand.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, 150).map((x) => x[0]);
  if (!pool.length) return { items: [] };
  const details = await igdb('games', `fields ${LITE},genres,themes; where id = (${pool.join(',')}); limit 150;`);
  const items = details.map((g) => {
    const c = cand.get(g.id)!;
    const overlap = (g.genres ?? []).reduce((s: number, x: number) => s + (genreW.get(x) ?? 0), 0) * 0.35
      + (g.themes ?? []).reduce((s: number, x: number) => s + (themeW.get(x) ?? 0), 0) * 0.25;
    const quality = ((g.total_rating ?? 60) - 60) / 20 + Math.log10(1 + (g.total_rating_count ?? 0)) * 0.6;
    return { game: { id: g.id, name: g.name, slug: g.slug, cover: g.cover, first_release_date: g.first_release_date, total_rating: g.total_rating, total_rating_count: g.total_rating_count },
      score: c.score + overlap + quality, because: [...c.because].slice(0, 3) };
  }).filter((x) => x.game.cover).sort((a, b) => b.score - a.score).slice(0, 60);
  await remember(items.map((x) => x.game));
  const names = Object.fromEntries(seedGames.map((g) => [g.id, { name: g.name, slug: g.slug }]));
  return { items, seeds: names };
}

// ------------------------------------------------------------------ Steam import
// Reads a public Steam library and matches each app to its IGDB game. Nothing is written for the
// member here; the browser shows the matches, the member chooses, and a database function imports.
async function steamId(input: unknown): Promise<string> {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw || raw.length > 200) throw new BadRequest('Enter your Steam profile link or ID.');
  const m = raw.match(/steamcommunity\.com\/(profiles|id)\/([^/?#]+)/i);
  const kind = m ? m[1].toLowerCase() : /^\d{17}$/.test(raw) ? 'profiles' : 'id';
  const val = m ? m[2] : raw;
  if (kind === 'profiles') {
    if (!/^\d{17}$/.test(val)) throw new BadRequest('That Steam profile link doesn’t look right.');
    return val;
  }
  if (!/^[A-Za-z0-9_-]{2,32}$/.test(val)) throw new BadRequest('That Steam profile name doesn’t look right.');
  const r = await fetch(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${STEAM_KEY}&vanityurl=${encodeURIComponent(val)}`);
  if (!r.ok) throw new Error(`Steam lookup failed (${r.status})`);
  const j = await r.json();
  if (j?.response?.success !== 1 || !/^\d{17}$/.test(j.response.steamid ?? '')) throw new BadRequest('We couldn’t find that Steam profile.');
  return j.response.steamid;
}

// Steam sign-in (OpenID 2.0). The browser hands us what Steam sent back; we ask Steam to confirm it,
// then record the verified Steam ID on the signed-in member's profile.
async function steamLink(p: any, req: Request) {
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await db.auth.getUser(jwt).catch(() => ({ data: { user: null } }));
  if (!user) throw new BadRequest('Sign in to connect Steam.');
  // Respect two-step verification: a member with an authenticator must have used it this session.
  try {
    const aal = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal;
    if ((user.factors ?? []).some((f: any) => f.status === 'verified') && aal !== 'aal2') throw new BadRequest('Confirm with your authenticator app first.');
  } catch (e) { if (e instanceof BadRequest) throw e; }

  const q = p.openid;
  if (!q || typeof q !== 'object' || Object.keys(q).length > 20) throw new BadRequest('Steam sign-in failed. Try again.');
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(q)) {
    if (!/^openid\.[a-z_.]{1,40}$/.test(k) || typeof v !== 'string' || v.length > 2000) throw new BadRequest('Steam sign-in failed. Try again.');
    fields[k] = v;
  }
  if (fields['openid.op_endpoint'] !== 'https://steamcommunity.com/openid/login') throw new BadRequest('Steam sign-in failed. Try again.');
  if (!ALLOWED.some((o) => (fields['openid.return_to'] ?? '').startsWith(o + '/'))) throw new BadRequest('Steam sign-in failed. Try again.');
  const m = (fields['openid.claimed_id'] ?? '').match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
  if (!m) throw new BadRequest('Steam sign-in failed. Try again.');
  const check = await fetch('https://steamcommunity.com/openid/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...fields, 'openid.mode': 'check_authentication' }),
  });
  if (!check.ok || !/is_valid\s*:\s*true/.test(await check.text())) throw new BadRequest('Steam couldn’t confirm that sign-in. Try again.');
  const { error } = await db.from('profiles').update({ steam_id: m[1], steam_linked_at: new Date().toISOString() }).eq('id', user.id);
  if (error) {
    if (/duplicate|unique/i.test(error.message)) throw new BadRequest('That Steam account is already connected to another Playlogue profile.');
    throw new Error(error.message);
  }
  return { steamid: m[1] };
}

async function steamPersona(id: string) {
  const r = await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${STEAM_KEY}&steamids=${id}`).catch(() => null);
  const pl = r?.ok ? (await r.json())?.response?.players?.[0] : null;
  return pl ? { name: String(pl.personaname ?? '').slice(0, 64), avatar: /^https:\/\/avatars\.(akamai\.|cloudflare\.|fastly\.)?steamstatic\.com\//.test(pl.avatarmedium ?? '') ? pl.avatarmedium : null } : null;
}

async function steamLibrary(p: any) {
  if (!STEAM_KEY) throw new BadRequest('Steam import isn’t switched on yet.');
  const id = await steamId(p.profile);
  const r = await fetch(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${STEAM_KEY}&steamid=${id}&include_appinfo=1&include_played_free_games=1&format=json`);
  if (!r.ok) throw new Error(`Steam library failed (${r.status})`);
  const owned: any[] = (await r.json())?.response?.games ?? [];
  if (!owned.length) throw new BadRequest('Your Steam game details are private, or the library is empty. In Steam, set Privacy settings → Game details to Public, then try again.');
  const apps = owned.slice(0, 5000);
  // Steam app id -> IGDB game id, 400 at a time.
  const map = new Map<string, number>();
  for (let i = 0; i < apps.length; i += 400) {
    const uids = apps.slice(i, i + 400).map((a) => `"${Number(a.appid)}"`).join(',');
    const rows = await igdb('external_games', `fields game,uid; where external_game_source = 1 & uid = (${uids}); limit 500;`)
      .catch(() => igdb('external_games', `fields game,uid; where category = 1 & uid = (${uids}); limit 500;`));
    for (const x of rows) if (x.game && !map.has(x.uid)) map.set(x.uid, x.game);
  }
  const ids = [...new Set(map.values())];
  const games = new Map<number, any>();
  for (let i = 0; i < ids.length; i += 500) for (const g of await byIds(ids.slice(i, i + 500))) games.set(g.id, g);
  await remember([...games.values()]);
  const items: any[] = [];
  const unmatched: string[] = [];
  for (const a of apps) {
    const g = games.get(map.get(String(a.appid)) ?? -1);
    if (!g) { unmatched.push(String(a.name ?? a.appid).slice(0, 120)); continue; }
    items.push({
      appid: a.appid, minutes: a.playtime_forever ?? 0, recent: (a.playtime_2weeks ?? 0) > 0,
      last: a.rtime_last_played ?? 0,
      game: { id: g.id, name: g.name, slug: g.slug, cover: g.cover ?? null, first_release_date: g.first_release_date ?? null },
    });
  }
  items.sort((x, y) => y.minutes - x.minutes);
  return { steamid: id, persona: await steamPersona(id), items, unmatched: unmatched.length, unmatchedNames: unmatched.slice(0, 40), total: apps.length };
}

// ------------------------------------------------------------------ actions
const TTL: Record<string, number> = { steam_link: 0, steam: 600, search: 86400, game: 86400, games: 86400, browse: 21600, home: 10800, meta: 604800, recommend: 3600 };

async function run(action: string, p: any): Promise<unknown> {
  switch (action) {
    case 'search': {
      const q = clean(p.q, 100);
      const limit = int(p.limit ?? 20, 1, 50, 20);
      const offset = int(p.offset ?? 0, 0, 2000, 0);
      const out = await igdb('games', `search "${q}"; fields ${LITE},platforms.abbreviation,parent_game.name,version_parent; limit ${limit}; offset ${offset};`);
      // Main titles first, then editions, preserving relevance order inside each group.
      const side = (g: any) => Number(!!(g.version_parent || g.parent_game));
      out.sort((a, b) => side(a) - side(b));
      await remember(out);
      return out;
    }
    case 'game': {
      const where = p.id != null ? `id = ${int(p.id, 1, 1e9)}` : (() => {
        if (typeof p.slug !== 'string' || !/^[a-z0-9-]{1,160}$/.test(p.slug)) throw new BadRequest('Invalid slug');
        return `slug = "${p.slug}"`;
      })();
      const [g] = await igdb('games', `fields ${FULL}; where ${where}; limit 1;`);
      if (!g) return null;
      await remember([g]);
      return g;
    }
    case 'games': {
      const list = ids(p.ids, 100);
      const out = await byIds(list);
      await remember(out);
      return out;
    }
    case 'browse': {
      const out = await browse(p);
      await remember(out);
      return out;
    }
    case 'home': {
      const t = now();
      const [hot, top, upcoming, calendar] = await Promise.all([
        trendingNow().catch(() => browse({ sort: 'trending' })),
        mainGames('total_rating_count >= 300 & cover != null', 'sort total_rating desc; limit 24;'),
        mainGames(`first_release_date > ${t} & cover != null`, 'sort hypes desc; limit 18;'),
        // Release calendar: the most anticipated games of the next six months, in date order.
        mainGames(`first_release_date > ${t} & first_release_date < ${t + 183 * 86400} & cover != null & hypes > 2`,
          'sort hypes desc; limit 60;', LITE + ',platforms.abbreviation')
          .then((list) => list.sort((a, b) => a.first_release_date - b.first_release_date).slice(0, 30)),
      ]);
      const trending = hot.slice(0, 24);
      const feature = await featured(hot).catch(() => []);
      const all = [...trending, ...top, ...upcoming, ...calendar];
      await remember(all);
      return { trending, top, upcoming, calendar, featured: feature, recent: trending, art: [] };
    }
    case 'meta': {
      const [genres, platforms] = await Promise.all([
        igdb('genres', 'fields name,slug; sort name asc; limit 100;'),
        igdb('platforms', 'fields name,abbreviation,generation,platform_family; where category = (1,5,6) | generation != null; sort name asc; limit 500;')
          .catch(() => igdb('platforms', 'fields name,abbreviation,generation; sort name asc; limit 500;')),
      ]);
      return { genres, platforms };
    }
    case 'recommend':
      return recommend(p);
    case 'steam':
      return steamLibrary(p);
    default:
      throw new BadRequest('Unknown action');
  }
}

async function hashKey(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const headers = { ...cors(origin), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
  if (ALLOWED.length && origin && !ALLOWED.includes(origin)) return new Response(JSON.stringify({ error: 'Origin not allowed' }), { status: 403, headers });

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (limited(ip)) return new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429, headers: { ...headers, 'Retry-After': '30' } });

  try {
    const raw = await req.text();
    if (raw.length > 64_000) throw new BadRequest('Request too large');
    const { action, params = {} } = JSON.parse(raw || '{}');
    if (typeof action !== 'string' || !(action in TTL)) throw new BadRequest('Unknown action');
    if (typeof params !== 'object' || params === null) throw new BadRequest('Invalid params');

    if (action === 'steam_link') return new Response(JSON.stringify({ data: await steamLink(params, req) }), { headers });

    const key = `${action}:${await hashKey(JSON.stringify(params))}`;
    const { data: hit } = await db.from('igdb_cache').select('data').eq('key', key).gt('expires_at', new Date().toISOString()).maybeSingle();
    if (hit) return new Response(JSON.stringify({ data: hit.data }), { headers: { ...headers, 'X-Cache': 'hit' } });

    const data = await run(action, params);
    await db.from('igdb_cache').upsert({ key, data: data ?? null, expires_at: new Date(Date.now() + TTL[action] * 1000).toISOString() });
    return new Response(JSON.stringify({ data }), { headers });
  } catch (e) {
    if (e instanceof BadRequest || e instanceof SyntaxError) {
      return new Response(JSON.stringify({ error: e.message }), { status: 400, headers });
    }
    console.error(e);
    return new Response(JSON.stringify({ error: 'Game data is temporarily unavailable.' }), { status: 502, headers });
  }
});
