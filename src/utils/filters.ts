import type { EraFilter, MediaItem, MediaType } from '../types';

export interface DiscoverFilterState {
  type: MediaType | 'all';
  genre: string;
  era: EraFilter;
  minRating: number;
  hiddenGemsOnly: boolean;
  creditQuery: string;
  searchQuery: string;
  sortBy: 'trending' | 'rating' | 'newest' | 'runtime';
}

export const DEFAULT_DISCOVER_FILTERS: DiscoverFilterState = {
  type: 'all',
  genre: 'all',
  era: 'all',
  minRating: 0,
  hiddenGemsOnly: false,
  creditQuery: '',
  searchQuery: '',
  sortBy: 'trending',
};

export function matchesEra(year: number, era: EraFilter, currentYear = new Date().getFullYear()): boolean {
  if (era === 'all') return true;
  if (era === '80s') return year >= 1980 && year <= 1989;
  if (era === '90s') return year >= 1990 && year <= 1999;
  if (era === '2000s') return year >= 2000 && year <= 2009;
  if (era === '2010s') return year >= 2010 && year <= 2019;
  if (era === 'new') return year >= currentYear - 4;
  return true;
}

export function isHiddenGem(item: MediaItem): boolean {
  const rating = item.rating || 0;
  const pop = item.popularity ?? 50;
  return rating >= 7.5 && pop <= 78;
}

export function filterCatalog(items: MediaItem[], filters: DiscoverFilterState): MediaItem[] {
  const searchLower = filters.searchQuery.trim().toLowerCase();
  const creditLower = filters.creditQuery.trim().toLowerCase();
  const genreLower = filters.genre.toLowerCase();

  const filtered = items.filter((item) => {
    if (filters.type !== 'all' && item.type !== filters.type) return false;
    if (filters.genre !== 'all' && !item.genres.some((g) => g.toLowerCase() === genreLower)) {
      return false;
    }
    if (!matchesEra(item.year, filters.era)) return false;
    if (filters.minRating > 0 && (item.rating || 0) < filters.minRating) return false;
    if (filters.hiddenGemsOnly && !isHiddenGem(item)) return false;
    if (creditLower) {
      const creditHay = `${item.cast.join(' ')} ${item.directors.join(' ')} ${item.studio || ''}`.toLowerCase();
      if (!creditHay.includes(creditLower)) return false;
    }
    if (searchLower) {
      const hay = `${item.title} ${item.overview} ${item.genres.join(' ')} ${item.cast.join(' ')} ${item.directors.join(' ')} ${item.studio || ''}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }
    return true;
  });

  if (filters.sortBy === 'rating') {
    return [...filtered].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  }
  if (filters.sortBy === 'newest') {
    return [...filtered].sort((a, b) => (b.year || 0) - (a.year || 0));
  }
  if (filters.sortBy === 'runtime') {
    return [...filtered].sort((a, b) => (a.runtimeMin || 999) - (b.runtimeMin || 999));
  }
  return filtered;
}

export function collectGenres(items: MediaItem[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const g of item.genres || []) {
      counts.set(g, (counts.get(g) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 18)
    .map(([name]) => name);
}
