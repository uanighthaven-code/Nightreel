import type { EraFilter, MediaItem, MediaType } from '../types';

export type MoodPresetId =
  | 'all'
  | 'edge'
  | 'feel-good'
  | 'mind-bending'
  | 'dark'
  | 'epic'
  | 'quick';

export interface MoodPreset {
  id: MoodPresetId;
  label: string;
  description: string;
  genres: string[];
  keywords: RegExp;
  maxRuntimeMin?: number;
}

export const MOOD_PRESETS: MoodPreset[] = [
  {
    id: 'edge',
    label: 'Edge of seat',
    description: 'Fast thrills, chases, and tense twists',
    genres: ['action', 'thriller', 'action & adventure', 'crime'],
    keywords: /\b(heist|assassin|manhunt|kidnap|hostage|espionage|covert|survival|high-stakes|conspiracy|cat-and-mouse)\b/i,
  },
  {
    id: 'feel-good',
    label: 'Feel-good',
    description: 'Warm, funny, uplifting watches',
    genres: ['comedy', 'family', 'romance', 'music'],
    keywords: /\b(heartwarming|uplifting|friendship|rom-com|hilarious|charming|wholesome|feel-good|coming-of-age)\b/i,
  },
  {
    id: 'mind-bending',
    label: 'Mind-bending',
    description: 'Sci-fi, mystery, and layered plots',
    genres: ['sci-fi', 'sci-fi & fantasy', 'mystery'],
    keywords: /\b(time travel|time loop|parallel universe|alternate reality|simulation|paradox|quantum|dimension|mind-bending|amnesia|telepath|psychic|multiverse)\b/i,
  },
  {
    id: 'dark',
    label: 'Dark & gritty',
    description: 'Shadows, crime, horror, heavy stakes',
    genres: ['horror', 'crime', 'war & politics'],
    keywords: /\b(serial killer|murderer|haunted|exorcism|dystopian|vengeance|noir|cartel|corrupt|sinister|occult|gruesome)\b/i,
  },
  {
    id: 'epic',
    label: 'Epic worlds',
    description: 'Grand fantasy, adventure, big scope',
    genres: ['fantasy', 'adventure', 'sci-fi & fantasy', 'history'],
    keywords: /\b(kingdom|empire|dynasty|dragon|galaxy|mythic|prophecy|rebellion|throne|odyssey|quest)\b/i,
  },
  {
    id: 'quick',
    label: 'Quick watch',
    description: 'Crisp episodes or movies under 105 min',
    genres: [],
    keywords: /.^/,
    maxRuntimeMin: 105,
  },
];

export function matchesMoodPreset(item: MediaItem, moodId: MoodPresetId): boolean {
  if (!moodId || moodId === 'all') return true;
  const preset = MOOD_PRESETS.find((m) => m.id === moodId);
  if (!preset) return true;
  if (moodId === 'quick') {
    const rt = item.runtimeMin || 0;
    if (item.type === 'movie') return rt > 0 && rt <= 105;
    return rt > 0 && rt <= 38;
  }
  const genreLower = (item.genres || []).map((g) => g.toLowerCase());
  const genreMatch = preset.genres.some((g) => genreLower.includes(g));
  const textMatch = preset.keywords.test(`${item.title} ${item.overview}`);
  return genreMatch || textMatch;
}

export type RuntimeFilter =
  | 'all'
  | 'under90'
  | '90to120'
  | 'over120'
  | 'shortEps'
  | 'longEps';

export const RUNTIME_FILTERS: Array<{ id: RuntimeFilter; label: string; description: string }> = [
  { id: 'all', label: 'Any length', description: 'Movies and episodes of any duration' },
  { id: 'under90', label: '< 90m movie', description: 'Tight feature films under 90 minutes' },
  { id: '90to120', label: '90–120m', description: 'Classic two-hour movie night fit' },
  { id: 'over120', label: '2h+ epic', description: 'Long-form feature films over two hours' },
  { id: 'shortEps', label: 'Eps ≤ 30m', description: 'Fast TV and anime episodes' },
  { id: 'longEps', label: 'Eps 40m+', description: 'Full-hour drama and prestige series' },
];

export function matchesRuntimeFilter(item: MediaItem, runtimeFilter: RuntimeFilter): boolean {
  if (!runtimeFilter || runtimeFilter === 'all') return true;
  const rt = item.runtimeMin || 0;
  if (rt <= 0) return false;
  if (runtimeFilter === 'under90') return item.type === 'movie' && rt < 90;
  if (runtimeFilter === '90to120') return item.type === 'movie' && rt >= 90 && rt <= 120;
  if (runtimeFilter === 'over120') return item.type === 'movie' && rt > 120;
  if (runtimeFilter === 'shortEps') return item.type !== 'movie' && rt <= 30;
  if (runtimeFilter === 'longEps') return item.type !== 'movie' && rt >= 40;
  return true;
}

export interface DiscoverFilterState {
  type: MediaType | 'all';
  genre: string;
  era: EraFilter;
  mood: MoodPresetId;
  runtimeFilter: RuntimeFilter;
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
  mood: 'all',
  runtimeFilter: 'all',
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
    if (filters.mood && filters.mood !== 'all' && !matchesMoodPreset(item, filters.mood)) return false;
    if (filters.runtimeFilter && filters.runtimeFilter !== 'all' && !matchesRuntimeFilter(item, filters.runtimeFilter)) {
      return false;
    }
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
