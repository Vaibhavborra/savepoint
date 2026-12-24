import { configured, supabase } from './supabase';
import type { Game, GameRow } from './types';

export class ApiError extends Error {}

const MOCK = import.meta.env.DEV && import.meta.env.VITE_MOCK === '1';
let mockImg: ((id: string) => string) | null = null;
if (MOCK) import('./mock').then((m) => { mockImg = m.mockImg; });

export async function igdb<T>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  if (MOCK) { const m = await import('./mock'); mockImg = m.mockImg; await new Promise((r) => setTimeout(r, 150)); return m.mockIgdb(action, params) as T; }
  if (!configured) throw new ApiError('Savepoint is not connected to its backend yet.');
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

export const year = (g: Pick<Game, 'first_release_date'>) =>
  g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null;

// Normalise both IGDB games and stored rows into one shape for cards.
export interface CardGame { id: number; slug: string; name: string; cover: string | null; year: number | null }
export const card = (g: Game | GameRow): CardGame =>
  'cover_id' in g
    ? { id: g.id, slug: g.slug, name: g.name, cover: g.cover_id, year: g.year }
    : { id: g.id, slug: g.slug, name: g.name, cover: g.cover?.image_id ?? null, year: year(g) };
