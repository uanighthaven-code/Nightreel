import type { CatalogHealth, CuratedListSummary, CustomEntry, MediaItem, ScheduleEntry } from '../types';

export function compactMediaItemForStorage(item: MediaItem): MediaItem {
  return {
    id: item.id,
    title: item.title,
    type: item.type,
    year: item.year,
    runtimeMin: item.runtimeMin,
    rating: item.rating,
    popularity: item.popularity,
    genres: (item.genres || []).slice(0, 5),
    overview: (item.overview || '').slice(0, 240),
    posterUrl: item.posterUrl,
    backdropUrl: item.backdropUrl,
    cast: [],
    directors: [],
    triggerWarnings: [],
    tmdbId: item.tmdbId,
    imdbId: item.imdbId,
    tvmazeId: item.tvmazeId,
    malId: item.malId,
    customEmbedUrl: item.customEmbedUrl,
    sourceProvider: item.sourceProvider,
    isCustom: item.isCustom,
  };
}

export async function fetchCatalogHealth(): Promise<CatalogHealth> {
  try {
    const res = await fetch('/api/catalog/health');
    if (!res.ok) return { tmdbConfigured: false, feeds: ['public'] };
    return (await res.json()) as CatalogHealth;
  } catch {
    return { tmdbConfigured: false, feeds: ['offline'] };
  }
}

export async function fetchDiscoverCatalog(
  type: 'all' | 'movie' | 'tv' | 'anime' = 'all',
  page = 1
): Promise<{
  items: MediaItem[];
  page: number;
  hasMore: boolean;
  tmdbConfigured: boolean;
}> {
  try {
    const res = await fetch(
      `/api/catalog/discover?type=${encodeURIComponent(type)}&page=${encodeURIComponent(String(page))}`
    );
    if (!res.ok) return { items: [], page, hasMore: false, tmdbConfigured: false };
    const data = (await res.json()) as {
      items?: MediaItem[];
      page?: number;
      hasMore?: boolean;
      tmdbConfigured?: boolean;
    };
    return {
      items: Array.isArray(data.items) ? data.items : [],
      page: Number(data.page || page),
      hasMore: Boolean(data.hasMore),
      tmdbConfigured: Boolean(data.tmdbConfigured),
    };
  } catch {
    return { items: [], page, hasMore: false, tmdbConfigured: false };
  }
}

export async function searchCatalog(query: string, type: 'all' | 'movie' | 'tv' | 'anime' = 'all'): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  try {
    const res = await fetch(`/api/catalog/search?q=${encodeURIComponent(query.trim())}&type=${encodeURIComponent(type)}`);
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: MediaItem[] };
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

export async function fetchItemDetails(id: string): Promise<MediaItem | null> {
  if (id.startsWith('custom-')) return null;
  try {
    const res = await fetch(`/api/catalog/details?id=${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    return (await res.json()) as MediaItem;
  } catch {
    return null;
  }
}

export async function fetchUpcomingSchedule(): Promise<ScheduleEntry[]> {
  try {
    const res = await fetch('/api/catalog/schedule');
    if (!res.ok) return [];
    const data = (await res.json()) as { entries?: ScheduleEntry[] };
    return Array.isArray(data.entries) ? data.entries : [];
  } catch {
    return [];
  }
}

export async function fetchCollection(collectionId: string): Promise<{
  id: string;
  name: string;
  parts: MediaItem[];
} | null> {
  if (!collectionId || !/^\d+$/.test(collectionId)) return null;
  try {
    const res = await fetch(`/api/catalog/collection?id=${encodeURIComponent(collectionId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string; name?: string; parts?: MediaItem[] };
    if (!Array.isArray(data.parts)) return null;
    return {
      id: data.id || collectionId,
      name: data.name || 'Collection',
      parts: data.parts,
    };
  } catch {
    return null;
  }
}

export async function fetchCuratedLists(): Promise<CuratedListSummary[]> {
  try {
    const res = await fetch('/api/catalog/curated-lists');
    if (!res.ok) return [];
    const data = (await res.json()) as { lists?: CuratedListSummary[] };
    return Array.isArray(data.lists) ? data.lists : [];
  } catch {
    return [];
  }
}

export async function fetchCuratedListItems(
  listId: string,
  limit = 32
): Promise<{
  name: string;
  description?: string;
  sourceLabel?: string;
  items: MediaItem[];
} | null> {
  try {
    const res = await fetch(`/api/catalog/curated-lists/${encodeURIComponent(listId)}?limit=${limit}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      list?: { name?: string; description?: string; sourceLabel?: string };
      items?: MediaItem[];
    };
    if (!Array.isArray(data.items)) return null;
    return {
      name: data.list?.name || 'Community List',
      description: data.list?.description,
      sourceLabel: data.list?.sourceLabel,
      items: data.items,
    };
  } catch {
    return null;
  }
}

export async function importExternalList(payload: {
  url?: string;
  rawText?: string;
  listName?: string;
}): Promise<{
  name: string;
  source: 'imdb' | 'letterboxd' | 'trakt' | 'tmdb' | 'csv' | 'text';
  sourceUrl?: string;
  items: MediaItem[];
  unresolvedCount: number;
  warning?: string;
  error?: string;
}> {
  const res = await fetch('/api/catalog/import-list', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      name: payload.listName || 'Imported List',
      source: 'text',
      items: [],
      unresolvedCount: 0,
      error: data?.error || 'Could not import that list right now.',
    };
  }
  return {
    name: data.name || payload.listName || 'Imported List',
    source: data.source || 'text',
    sourceUrl: data.sourceUrl,
    items: Array.isArray(data.items) ? data.items : [],
    unresolvedCount: Number(data.unresolvedCount || 0),
    warning: data.warning,
  };
}

export function customEntryToMediaItem(entry: CustomEntry): MediaItem {
  return {
    id: entry.id,
    title: entry.title,
    type: entry.type,
    year: entry.year,
    runtimeMin: entry.runtimeMin,
    rating: 0,
    popularity: 50,
    genres: entry.genres.length ? entry.genres : ['Custom'],
    overview: entry.overview || 'Custom entry saved in your NightReel room.',
    posterUrl: entry.posterUrl || undefined,
    backdropUrl: entry.posterUrl || undefined,
    cast: entry.cast || [],
    directors: entry.directors || [],
    studio: entry.studio || undefined,
    triggerWarnings: entry.triggerWarnings || [],
    tmdbId: entry.tmdbId || undefined,
    imdbId: entry.imdbId || undefined,
    customEmbedUrl: entry.customEmbedUrl || undefined,
    sourceProvider: 'custom',
    isCustom: true,
  };
}
