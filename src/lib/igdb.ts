import { configured, supabase } from './supabase';
import type { Game, GameRow } from './types';

export class ApiError extends Error {}

const MOCK = import.meta.env.DEV && import.meta.env.VITE_MOCK === '1';
let mockImg: ((id: string) => string) | null = null;
if (MOCK) import('./mock').then((m) => { mockImg = m.mockImg; });

export async function igdb<T>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  if (MOCK) { const m = await import('./mock'); mockImg = m.mockImg; await new Promise((r) => setTimeout(r, 150)); return m.mockIgdb(action, params) as T; }
  if (!configured) throw new ApiError('Playlogue is not connected to its backend yet.');
  // Local development against a locally served edge function.
  const local = import.meta.env.DEV ? import.meta.env.VITE_FUNCTIONS_URL : undefined;
  if (local) {
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    const r = await fetch(local, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ action, params }) });
    const j = await r.json();
    if (!r.ok) throw new ApiError(j.error ?? 'Game data is temporarily unavailable.');
    return j.data as T;
  }
  const { data, error } = await supabase.functions.invoke('igdb', { body: { action, params } });
  if (error) {
    let msg = 'Game data is temporarily unavailable.';
    try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg; } catch { /* keep default */ }
    throw new ApiError(msg);
  }
  return (data as { data: T }).data;
}

export type ImgSize = 'cover_small' | 'cover_big' | 'cover_big_2x' | 'screenshot_med' | 'screenshot_big' | 'screenshot_huge' | '720p' | '1080p' | 'thumb';
export const img = (id: string | null | undefined, size: ImgSize = 'cover_big') =>
  !id ? null : MOCK && mockImg ? mockImg(id) : `https://images.igdb.com/igdb/image/upload/t_${size}/${id}.jpg`;
// Logos keep their transparency as PNG.
export const logo = (id: string | null | undefined) =>
  !id ? null : `https://images.igdb.com/igdb/image/upload/t_logo_med_2x/${id}.png`;

export const year = (g: Pick<Game, 'first_release_date'>) =>
  g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null;

// Normalise both IGDB games and stored rows into one shape for cards.
export interface CardGame { id: number; slug: string; name: string; cover: string | null; year: number | null }
export const card = (g: Game | GameRow): CardGame =>
  'cover_id' in g
    ? { id: g.id, slug: g.slug, name: g.name, cover: g.cover_id, year: g.year }
    : { id: g.id, slug: g.slug, name: g.name, cover: g.cover?.image_id ?? null, year: year(g) };
