// Development-only fixture data for layout review. Never bundled in production.
import type { Game } from './types';

const NAMES = ['Hollow Lantern', 'Sea of Ash', 'Neon Requiem', 'The Long Orbit', 'Moss and Iron', 'Paper Kingdoms', 'Saltwind', 'Glass Cathedral', 'Ember Run', 'Quiet Signal', 'Wolf Season', 'Starlit Depot', 'Cinder Vale', 'Low Tide Heist', 'Northbound', 'Ghost Arcade', 'Clockwork Garden', 'Velvet Static', 'Iron Lullaby', 'The Ninth Gate', 'Small Hours', 'Driftline', 'Copper Saint', 'Lumen', 'Echo Harbour', 'Red Mesa', 'Frostline Tactics', 'Pale Engine', 'Orchard', 'Tin Soldiers', 'Midnight Ferry', 'Bright Machine'];
const HUES = [8, 28, 200, 260, 140, 320, 45, 180, 350, 220, 100, 280];

export const mockImg = (id: string) => {
  const n = Number(id.replace(/\D/g, '')) || 0;
  const h = HUES[n % HUES.length];
  const wide = id.startsWith('art');
  const [w, hgt] = wide ? [1920, 1080] : [264, 352];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${hgt}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},55%,42%)"/><stop offset="1" stop-color="hsl(${(h + 40) % 360},50%,14%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w * 0.7}" cy="${hgt * 0.32}" r="${w * 0.22}" fill="hsl(${(h + 20) % 360},70%,70%)" opacity=".35"/><path d="M0 ${hgt * 0.75} Q ${w * 0.3} ${hgt * 0.55} ${w * 0.6} ${hgt * 0.72} T ${w} ${hgt * 0.62} V ${hgt} H 0 Z" fill="hsl(${h},40%,8%)" opacity=".7"/>${wide ? '' : `<text x="18" y="${hgt - 26}" font-family="Georgia" font-size="26" fill="#fff" opacity=".92">${NAMES[n % NAMES.length]}</text>`}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const game = (i: number): Game => ({
  id: 1000 + i,
  name: NAMES[i % NAMES.length],
  slug: NAMES[i % NAMES.length].toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  cover: { image_id: `c${i}` },
  first_release_date: Date.UTC(1998 + ((i * 7) % 28), i % 12, 1) / 1000,
  total_rating: 70 + (i % 25),
  total_rating_count: 50 + i * 13,
});
const list = (n: number, off = 0) => Array.from({ length: n }, (_, i) => game(i + off));

export function mockIgdb(action: string, p: Record<string, unknown>): unknown {
  switch (action) {
    case 'home': return { trending: list(14), top: list(14, 7), upcoming: list(10, 3), recent: list(12, 11), art: [{ image_id: 'art3', game: { name: NAMES[3], slug: 'the-long-orbit' } }] };
    case 'browse': return list(36, (Number(p.page) || 0) * 5);
    case 'search': return list(8, String(p.q).length);
    case 'games': return (p.ids as number[]).map((id) => game(id - 1000));
    case 'meta': return { genres: [{ id: 1, name: 'Adventure' }, { id: 2, name: 'Role-playing (RPG)' }, { id: 3, name: 'Strategy' }], platforms: [{ id: 6, name: 'PC (Microsoft Windows)' }, { id: 167, name: 'PlayStation 5' }] };
    case 'recommend': return { items: [], seeds: {} };
    case 'game': {
      const i = Math.max(0, NAMES.findIndex((n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-') === p.slug));
      return {
        ...game(i),
        summary: 'A lighthouse keeper on a drowned coast discovers that the beam does more than guide ships: it holds back a tide of memories that the town would rather forget. Explore flooded streets by boat, restore the lamps of the old harbour and decide which stories are worth keeping.\n\nHand-painted environments, a score recorded with a small string ensemble, and a branching ending shaped by who you choose to remember.',
        genres: [{ id: 1, name: 'Adventure' }, { id: 2, name: 'Puzzle' }, { id: 3, name: 'Indie' }],
        themes: [{ id: 1, name: 'Mystery' }, { id: 2, name: 'Drama' }],
        game_modes: [{ id: 1, name: 'Single player' }],
        platforms: [{ id: 6, name: 'PC (Microsoft Windows)', abbreviation: 'PC' }, { id: 167, name: 'PlayStation 5', abbreviation: 'PS5' }, { id: 130, name: 'Nintendo Switch', abbreviation: 'Switch' }],
        involved_companies: [{ id: 1, developer: true, publisher: false, company: { id: 1, name: 'Harbourlight Studio' } }, { id: 2, developer: false, publisher: true, company: { id: 2, name: 'Northwind Interactive' } }],
        artworks: [{ image_id: `art${i}` }],
        screenshots: [{ image_id: 'art1' }, { image_id: 'art2' }, { image_id: 'art5' }],
        similar_games: list(12, i + 1),
        aggregated_rating: 84, aggregated_rating_count: 31,
      };
    }
  }
  return null;
}
