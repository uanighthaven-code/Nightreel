import type { CatalogHealth, CustomEntry, MediaItem, ScheduleEntry } from '../types';

export async function fetchCatalogHealth(): Promise<CatalogHealth> {
  try {
    const res = await fetch('/api/catalog/health');
    if (!res.ok) return { tmdbConfigured: false, feeds: ['public'] };
    return (await res.json()) as CatalogHealth;
  } catch {
    return { tmdbConfigured: false, feeds: ['offline'] };
  }
}

export async function fetchDiscoverCatalog(type: 'all' | 'movie' | 'tv' | 'anime' = 'all'): Promise<{
  items: MediaItem[];
  tmdbConfigured: boolean;
}> {
  try {
    const res = await fetch(`/api/catalog/discover?type=${encodeURIComponent(type)}`);
    if (!res.ok) return { items: [], tmdbConfigured: false };
    const data = (await res.json()) as { items?: MediaItem[]; tmdbConfigured?: boolean };
    return { items: Array.isArray(data.items) ? data.items : [], tmdbConfigured: Boolean(data.tmdbConfigured) };
  } catch {
    return { items: [], tmdbConfigured: false };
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
