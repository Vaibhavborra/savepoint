import { queryOptions } from '@tanstack/react-query';
import { igdb } from './igdb';
import type { Game } from './types';

export const gameQuery = (slug: string) => queryOptions({
  queryKey: ['game', slug],
  queryFn: () => igdb<Game | null>('game', { slug }),
  staleTime: 5 * 60_000,
});

export const metaQuery = () => queryOptions({
  queryKey: ['meta'],
  queryFn: () => igdb<{ genres: { id: number; name: string }[]; platforms: { id: number; name: string; abbreviation?: string; generation?: number }[] }>('meta'),
  staleTime: Infinity,
});

export const gamesByIds = (ids: number[]) => queryOptions({
  queryKey: ['games', ids.join(',')],
  queryFn: () => igdb<Game[]>('games', { ids }),
  enabled: ids.length > 0,
  staleTime: 10 * 60_000,
});
