import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { EpisodeInfo, MediaItem, ScheduleEntry } from './src/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const TMDB_KEY = process.env.TMDB_API_KEY?.trim() || '';
const CACHE_TTL_MS = 10 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit || Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCached<T>(key: string, data: T): T {
  if (cache.size > 120) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
  return data;
}

async function fetchJson<T>(url: string, timeoutMs = 6500): Promise<T | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'NightReel/1.0',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function stripHtml(input?: string | null): string {
  if (!input) return '';
  return input.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function inferTriggerWarnings(text: string, genres: string[]): string[] {
  const lower = `${text} ${genres.join(' ')}`.toLowerCase();
  const warnings: string[] = [];
  if (/\b(dog dies|animal abuse|animal harm|animal cruelty|pet dies|horse dies)\b/.test(lower)) {
    warnings.push('Animal harm');
  }
  if (/\b(sexual assault|rape|abuse)\b/.test(lower)) {
    warnings.push('Sexual violence / abuse');
  }
  if (/\b(suicide|self-harm|self harm)\b/.test(lower)) {
    warnings.push('Self-harm themes');
  }
  if (/\b(gore|brutal|torture|slasher|graphic violence)\b/.test(lower)) {
    warnings.push('Graphic violence');
  }
  if (/\b(strobe|flashing lights|epilepsy)\b/.test(lower)) {
    warnings.push('Flashing lights');
  }
  return warnings;
}

function slugId(prefix: string, raw: string | number): string {
  return `${prefix}-${String(raw).replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

function upgradeItunesArt(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/\d+x\d+bb/, '600x900bb');
}

// ---------------------------------------------------------------------------
// TMDB Adapters (automatically enabled when TMDB_API_KEY env secret is set)
// ---------------------------------------------------------------------------

interface TmdbListResult {
  results?: Array<{
    id: number;
    title?: string;
    name?: string;
    media_type?: string;
    overview?: string;
    poster_path?: string;
    backdrop_path?: string;
    release_date?: string;
    first_air_date?: string;
    vote_average?: number;
    popularity?: number;
    genre_ids?: number[];
    original_language?: string;
  }>;
}

const TMDB_GENRES: Record<number, string> = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History',
  27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi',
  53: 'Thriller', 10752: 'War', 37: 'Western', 10759: 'Action & Adventure',
  10765: 'Sci-Fi & Fantasy', 10768: 'War & Politics',
};

function mapTmdbItem(item: NonNullable<TmdbListResult['results']>[number], fallbackType?: 'movie' | 'tv'): MediaItem {
  const isAnime = (item.genre_ids || []).includes(16) && item.original_language === 'ja';
  const baseType = item.media_type === 'tv' || fallbackType === 'tv' ? 'tv' : 'movie';
  const type = isAnime ? 'anime' : baseType;
  const dateStr = item.release_date || item.first_air_date || '';
  const year = dateStr ? Number(dateStr.slice(0, 4)) || new Date().getFullYear() : new Date().getFullYear();
  const genres = (item.genre_ids || []).map((g) => TMDB_GENRES[g]).filter(Boolean);
  const overview = item.overview || 'No synopsis available yet.';
  return {
    id: slugId(`tmdb-${baseType}`, item.id),
    title: item.title || item.name || 'Untitled',
    type,
    year,
    runtimeMin: type === 'movie' ? 115 : type === 'anime' ? 24 : 45,
    rating: Number(((item.vote_average || 0)).toFixed(1)),
    popularity: Math.round(item.popularity || 50),
    genres: genres.length ? genres : [type === 'anime' ? 'Anime' : 'Drama'],
    overview,
    posterUrl: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : undefined,
    backdropUrl: item.backdrop_path ? `https://image.tmdb.org/t/p/w1280${item.backdrop_path}` : undefined,
    cast: [],
    directors: [],
    triggerWarnings: inferTriggerWarnings(overview, genres),
    tmdbId: String(item.id),
    sourceProvider: 'tmdb',
  };
}

async function discoverTmdb(type: string): Promise<MediaItem[]> {
  if (!TMDB_KEY) return [];
  if (type === 'all') {
    const [movies, tv, anime] = await Promise.all([
      discoverTmdb('movie'),
      discoverTmdb('tv'),
      discoverTmdb('anime'),
    ]);
    const buckets = [movies, tv, anime].filter((b) => b.length > 0);
    const merged: MediaItem[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(0, ...buckets.map((b) => b.length));
    for (let idx = 0; idx < maxLen; idx++) {
      for (const b of buckets) {
        const item = b[idx];
        if (!item || seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged.slice(0, 60);
  }
  const pathUrl =
    type === 'movie'
      ? `/trending/movie/week`
      : type === 'tv'
      ? `/trending/tv/week`
      : `/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc`;
  const sep = pathUrl.includes('?') ? '&' : '?';
  const data = await fetchJson<TmdbListResult>(`https://api.themoviedb.org/3${pathUrl}${sep}api_key=${encodeURIComponent(TMDB_KEY)}`);
  if (!data?.results) return [];
  return data.results
    .filter((r) => r.media_type !== 'person')
    .slice(0, 20)
    .map((r) => mapTmdbItem(r, type === 'tv' || type === 'anime' ? 'tv' : 'movie'));
}

// ---------------------------------------------------------------------------
// Public Zero-Key Adapters (TVMaze, Jikan, iTunes)
// ---------------------------------------------------------------------------

interface TvMazeShow {
  id: number;
  name: string;
  genres?: string[];
  runtime?: number | null;
  averageRuntime?: number | null;
  premiered?: string | null;
  rating?: { average?: number | null };
  weight?: number;
  summary?: string | null;
  image?: { medium?: string; original?: string };
  network?: { name?: string };
  webChannel?: { name?: string };
  externals?: { imdb?: string | null; thetvdb?: number | null };
}

function mapTvMazeShow(s: TvMazeShow): MediaItem {
  const genres = s.genres && s.genres.length ? s.genres : ['Drama'];
  const overview = stripHtml(s.summary) || 'No synopsis available yet.';
  const year = s.premiered ? Number(s.premiered.slice(0, 4)) || 2024 : 2024;
  const isAnime = genres.some((g) => g.toLowerCase() === 'anime');
  return {
    id: slugId('tvmaze', s.id),
    title: s.name,
    type: isAnime ? 'anime' : 'tv',
    year,
    runtimeMin: s.averageRuntime || s.runtime || (isAnime ? 24 : 45),
    rating: s.rating?.average ? Number(s.rating.average.toFixed(1)) : 7.0,
    popularity: s.weight ?? 50,
    genres,
    overview,
    posterUrl: s.image?.medium || s.image?.original,
    backdropUrl: s.image?.original || s.image?.medium,
    cast: [],
    directors: [],
    studio: s.network?.name || s.webChannel?.name,
    triggerWarnings: inferTriggerWarnings(overview, genres),
    imdbId: s.externals?.imdb || undefined,
    tvmazeId: String(s.id),
    sourceProvider: 'tvmaze',
  };
}

interface JikanAnime {
  mal_id: number;
  title: string;
  title_english?: string | null;
  synopsis?: string | null;
  score?: number | null;
  popularity?: number | null;
  year?: number | null;
  aired?: { prop?: { from?: { year?: number | null } } };
  episodes?: number | null;
  duration?: string | null;
  images?: { jpg?: { image_url?: string; large_image_url?: string } };
  genres?: Array<{ name: string }>;
  studios?: Array<{ name: string }>;
  trailer?: { url?: string | null; embed_url?: string | null };
}

function parseJikanDuration(dur?: string | null): number {
  if (!dur) return 24;
  const hrMatch = dur.match(/(\d+)\s*hr/);
  const minMatch = dur.match(/(\d+)\s*min/);
  return (hrMatch ? Number(hrMatch[1]) * 60 : 0) + (minMatch ? Number(minMatch[1]) : 0) || 24;
}

function mapJikanAnime(a: JikanAnime): MediaItem {
  const genres = (a.genres || []).map((g) => g.name);
  const overview = (a.synopsis || '').replace(/\[Written by MAL Rewrite\]/gi, '').trim() || 'No synopsis available yet.';
  const year = a.year || a.aired?.prop?.from?.year || 2024;
  const pop = a.popularity ? Math.max(1, 100 - Math.min(99, Math.round(a.popularity / 50))) : 60;
  return {
    id: slugId('jikan', a.mal_id),
    title: a.title_english || a.title,
    type: 'anime',
    year,
    runtimeMin: parseJikanDuration(a.duration),
    rating: a.score ? Number(a.score.toFixed(1)) : 7.5,
    popularity: pop,
    genres: genres.length ? genres : ['Anime'],
    overview,
    posterUrl: a.images?.jpg?.large_image_url || a.images?.jpg?.image_url,
    backdropUrl: a.images?.jpg?.large_image_url || a.images?.jpg?.image_url,
    cast: [],
    directors: [],
    studio: a.studios?.[0]?.name,
    trailerUrl: a.trailer?.url || undefined,
    triggerWarnings: inferTriggerWarnings(overview, genres),
    malId: String(a.mal_id),
    totalEpisodes: a.episodes || undefined,
    sourceProvider: 'jikan',
  };
}

interface ItunesMovie {
  trackId: number;
  trackName?: string;
  artistName?: string;
  longDescription?: string;
  shortDescription?: string;
  artworkUrl100?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  trackTimeMillis?: number;
  previewUrl?: string;
}

function mapItunesMovie(m: ItunesMovie): MediaItem {
  const overview = m.longDescription || m.shortDescription || 'Feature film from the live catalog.';
  const genres = m.primaryGenreName ? [m.primaryGenreName] : ['Movie'];
  const year = m.releaseDate ? Number(m.releaseDate.slice(0, 4)) || 2020 : 2020;
  const runtimeMin = m.trackTimeMillis ? Math.round(m.trackTimeMillis / 60000) : 112;
  return {
    id: slugId('itunes', m.trackId),
    title: m.trackName || 'Untitled Film',
    type: 'movie',
    year,
    runtimeMin: runtimeMin || 110,
    rating: 7.4,
    popularity: 65,
    genres,
    overview,
    posterUrl: upgradeItunesArt(m.artworkUrl100),
    backdropUrl: upgradeItunesArt(m.artworkUrl100),
    cast: [],
    directors: m.artistName ? [m.artistName] : [],
    trailerUrl: m.previewUrl || undefined,
    triggerWarnings: inferTriggerWarnings(overview, genres),
    sourceProvider: 'itunes',
  };
}

interface ItunesRssEntry {
  id?: { attributes?: { 'im:id'?: string }; label?: string };
  'im:name'?: { label?: string };
  'im:artist'?: { label?: string };
  'im:image'?: Array<{ label?: string; attributes?: { height?: string } }>;
  summary?: { label?: string };
  category?: { attributes?: { label?: string } };
  'im:releaseDate'?: { label?: string };
  link?: Array<{ attributes?: { rel?: string; type?: string; href?: string } }>;
}

function mapItunesRssMovie(entry: ItunesRssEntry, rankIndex: number): MediaItem | null {
  const rawId = entry.id?.attributes?.['im:id'];
  const rawTitle = entry['im:name']?.label?.trim();
  if (!rawId || !rawTitle) return null;
  const title = rawTitle.replace(/\s*\(\d{4}\)$/, '').trim() || rawTitle;
  const overview = entry.summary?.label?.trim() || 'Feature film from the live top-movies feed.';
  const genre = entry.category?.attributes?.label?.trim() || 'Movie';
  const genres = [genre];
  const dateLabel = entry['im:releaseDate']?.label || '';
  const yearMatch = dateLabel.match(/^(\d{4})/) || rawTitle.match(/\((\d{4})\)$/);
  const year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
  const images = entry['im:image'] || [];
  const largestImg = images[images.length - 1]?.label;
  const posterUrl = upgradeItunesArt(largestImg);
  const previewLink = (entry.link || []).find((l) => l.attributes?.rel === 'enclosure')?.attributes?.href;
  const popularity = Math.max(40, 100 - rankIndex * 2);
  // Deterministic modest baseline score range when Apple RSS omits numerical ratings
  const rating = Number((7.1 + ((Number(rawId) % 15) / 10)).toFixed(1));
  return {
    id: slugId('itunes', rawId),
    title,
    type: 'movie',
    year,
    runtimeMin: 112,
    rating: Math.min(8.6, rating),
    popularity,
    genres,
    overview,
    posterUrl,
    backdropUrl: posterUrl,
    cast: [],
    directors: entry['im:artist']?.label ? [entry['im:artist'].label] : [],
    trailerUrl: previewLink || undefined,
    triggerWarnings: inferTriggerWarnings(overview, genres),
    sourceProvider: 'itunes',
  };
}

async function discoverTvMaze(): Promise<{ tv: MediaItem[]; anime: MediaItem[] }> {
  const pages = await Promise.all([
    fetchJson<TvMazeShow[]>('https://api.tvmaze.com/shows?page=0'),
    fetchJson<TvMazeShow[]>('https://api.tvmaze.com/shows?page=1'),
    fetchJson<TvMazeShow[]>('https://api.tvmaze.com/shows?page=2'),
    fetchJson<TvMazeShow[]>('https://api.tvmaze.com/shows?page=3'),
    fetchJson<TvMazeShow[]>('https://api.tvmaze.com/shows?page=4'),
  ]);
  const all = pages.flatMap((p) => (Array.isArray(p) ? p : []));
  const seen = new Set<number>();
  const unique = all.filter((s) => {
    if (!s?.id || seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });

  const tv = unique
    .filter((s) => s.weight && s.weight > 75 && s.image?.medium && !(s.genres || []).includes('Anime'))
    .sort((a, b) => (b.rating?.average || 0) - (a.rating?.average || 0))
    .slice(0, 24)
    .map(mapTvMazeShow);

  const anime = unique
    .filter((s) => (s.genres || []).includes('Anime') && s.image?.medium)
    .sort((a, b) => (b.rating?.average || 0) - (a.rating?.average || 0))
    .slice(0, 18)
    .map(mapTvMazeShow);

  return { tv, anime };
}

async function discoverJikan(): Promise<MediaItem[]> {
  const data = await fetchJson<{ data?: JikanAnime[] }>('https://api.jikan.moe/v4/top/anime?limit=16&filter=bypopularity', 3000);
  if (Array.isArray(data?.data) && data.data.length > 0) {
    return data.data.map(mapJikanAnime);
  }
  return [];
}

async function discoverItunesTopMovies(): Promise<MediaItem[]> {
  const cacheKey = 'itunes:topmovies';
  const cached = getCached<MediaItem[]>(cacheKey);
  if (cached) return cached;

  const rss = await fetchJson<{ feed?: { entry?: ItunesRssEntry[] } }>(
    'https://itunes.apple.com/us/rss/topmovies/limit=25/json',
    5500
  );
  const entries = Array.isArray(rss?.feed?.entry) ? rss.feed.entry : [];
  const mapped = entries
    .map((e, idx) => mapItunesRssMovie(e, idx))
    .filter((item): item is MediaItem => item !== null);
  if (mapped.length > 0) {
    setCached(cacheKey, mapped);
  }
  return mapped;
}

async function discoverItunesMovies(term = 'matrix'): Promise<MediaItem[]> {
  const data = await fetchJson<{ results?: ItunesMovie[] }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=US&media=movie&entity=movie&limit=8`,
    4000
  );
  if (Array.isArray(data?.results) && data.results.length > 0) {
    return data.results.filter((r) => r.trackId && r.trackName && r.artworkUrl100).map(mapItunesMovie);
  }
  const top = await discoverItunesTopMovies();
  const q = term.trim().toLowerCase();
  if (!q) return top.slice(0, 12);
  return top.filter(
    (m) =>
      m.title.toLowerCase().includes(q) ||
      m.overview.toLowerCase().includes(q) ||
      m.genres.some((g) => g.toLowerCase().includes(q)) ||
      m.directors.some((d) => d.toLowerCase().includes(q))
  );
}

// ---------------------------------------------------------------------------
// Express App
// ---------------------------------------------------------------------------

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/catalog/health', (_req: Request, res: Response) => {
  res.json({
    tmdbConfigured: Boolean(TMDB_KEY),
    feeds: TMDB_KEY ? ['tmdb', 'tvmaze', 'jikan'] : ['tvmaze', 'jikan', 'itunes'],
  });
});

app.get('/api/catalog/discover', async (req: Request, res: Response) => {
  const type = String(req.query.type || 'all').toLowerCase();
  const cacheKey = `discover:${type}`;
  const cached = getCached<MediaItem[]>(cacheKey);
  if (cached) {
    return res.json({ items: cached, tmdbConfigured: Boolean(TMDB_KEY), cached: true });
  }

  let items: MediaItem[] = [];
  if (TMDB_KEY) {
    items = await discoverTmdb(type);
  }

  if (items.length < 6) {
    const needTvMaze = type === 'all' || type === 'tv' || type === 'anime';
    const needJikan = type === 'all' || type === 'anime';
    const needMovies = type === 'all' || type === 'movie';

    const [tvMazeRes, jikanRes, moviesRes] = await Promise.allSettled([
      needTvMaze ? discoverTvMaze() : Promise.resolve({ tv: [], anime: [] }),
      needJikan ? discoverJikan() : Promise.resolve([]),
      needMovies ? discoverItunesTopMovies() : Promise.resolve([]),
    ]);

    const buckets: MediaItem[][] = [];
    if (moviesRes.status === 'fulfilled' && moviesRes.value.length > 0) {
      buckets.push(moviesRes.value);
    }
    if (tvMazeRes.status === 'fulfilled') {
      if ((type === 'all' || type === 'tv') && tvMazeRes.value.tv.length > 0) {
        buckets.push(tvMazeRes.value.tv);
      }
      if ((type === 'all' || type === 'anime') && tvMazeRes.value.anime.length > 0) {
        buckets.push(tvMazeRes.value.anime);
      }
    }
    if (jikanRes.status === 'fulfilled' && jikanRes.value.length > 0) {
      buckets.push(jikanRes.value);
    }

    const merged: MediaItem[] = [...items];
    const seen = new Set(merged.map((i) => `${i.type}:${i.title.toLowerCase()}`));

    // Interleave buckets so movies, TV, and anime appear together right at the top
    const maxLen = Math.max(0, ...buckets.map((b) => b.length));
    for (let idx = 0; idx < maxLen; idx++) {
      for (const b of buckets) {
        const item = b[idx];
        if (!item) continue;
        if (type !== 'all' && item.type !== type) continue;
        const key = `${item.type}:${item.title.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(item);
        }
      }
    }
    items = merged.slice(0, 64);
  }

  setCached(cacheKey, items);
  return res.json({ items, tmdbConfigured: Boolean(TMDB_KEY), cached: false });
});

app.get('/api/catalog/search', async (req: Request, res: Response) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const type = String(req.query.type || 'all').toLowerCase();
  if (!q) {
    return res.json({ items: [], tmdbConfigured: Boolean(TMDB_KEY) });
  }
  const cacheKey = `search:${type}:${q.toLowerCase()}`;
  const cached = getCached<MediaItem[]>(cacheKey);
  if (cached) return res.json({ items: cached, tmdbConfigured: Boolean(TMDB_KEY), cached: true });

  const tasks: Array<Promise<MediaItem[]>> = [];

  if (TMDB_KEY) {
    tasks.push(
      fetchJson<TmdbListResult>(
        `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(q)}&api_key=${encodeURIComponent(TMDB_KEY)}`
      ).then((d) =>
        (d?.results || [])
          .filter((r) => r.media_type === 'movie' || r.media_type === 'tv')
          .slice(0, 18)
          .map((r) => mapTmdbItem(r))
      )
    );
  } else {
    if (type === 'all' || type === 'tv') {
      tasks.push(
        fetchJson<Array<{ show: TvMazeShow }>>(
          `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`
        ).then((d) => (Array.isArray(d) ? d.slice(0, 14).map((x) => mapTvMazeShow(x.show)) : []))
      );
    }
    if (type === 'all' || type === 'anime') {
      tasks.push(
        fetchJson<{ data?: JikanAnime[] }>(
          `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=10`
        ).then((d) => (Array.isArray(d?.data) ? d.data.map(mapJikanAnime) : []))
      );
    }
    if (type === 'all' || type === 'movie') {
      tasks.push(discoverItunesMovies(q));
    }
  }

  const settled = await Promise.allSettled(tasks);
  const seen = new Set<string>();
  const items: MediaItem[] = [];
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      for (const item of r.value) {
        if (type !== 'all' && item.type !== type) continue;
        const key = `${item.type}:${item.title.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          items.push(item);
        }
      }
    }
  }

  setCached(cacheKey, items);
  return res.json({ items, tmdbConfigured: Boolean(TMDB_KEY) });
});

app.get('/api/catalog/details', async (req: Request, res: Response) => {
  const id = String(req.query.id || '').trim();
  if (!id) return res.status(400).json({ error: 'Missing id' });

  const cacheKey = `details:${id}`;
  const cached = getCached<Partial<MediaItem>>(cacheKey);
  if (cached) return res.json(cached);

  if (id.startsWith('tvmaze-')) {
    const rawId = id.replace('tvmaze-', '');
    const data = await fetchJson<
      TvMazeShow & {
        _embedded?: {
          cast?: Array<{ person: { name: string } }>;
          crew?: Array<{ type: string; person: { name: string } }>;
          episodes?: Array<{
            season: number;
            number: number;
            name: string;
            airdate?: string;
            runtime?: number;
            summary?: string;
          }>;
        };
      }
    >(`https://api.tvmaze.com/shows/${encodeURIComponent(rawId)}?embed[]=cast&embed[]=crew&embed[]=episodes`);
    if (!data) return res.status(404).json({ error: 'Show not found' });
    const base = mapTvMazeShow(data);
    const cast = (data._embedded?.cast || []).slice(0, 12).map((c) => c.person.name);
    const directors = (data._embedded?.crew || [])
      .filter((c) => /creator|director|showrunner/i.test(c.type))
      .slice(0, 4)
      .map((c) => c.person.name);
    const episodes: EpisodeInfo[] = (data._embedded?.episodes || []).slice(0, 200).map((e) => ({
      season: e.season,
      episode: e.number || 1,
      title: e.name || `Episode ${e.number}`,
      airDate: e.airdate || undefined,
      runtimeMin: e.runtime || base.runtimeMin,
      overview: stripHtml(e.summary) || undefined,
    }));
    const seasons = new Set(episodes.map((e) => e.season)).size;
    const enriched: MediaItem = {
      ...base,
      cast,
      directors: Array.from(new Set(directors)),
      totalSeasons: seasons || 1,
      totalEpisodes: episodes.length || undefined,
      episodes,
    };
    setCached(cacheKey, enriched);
    return res.json(enriched);
  }

  if (id.startsWith('jikan-')) {
    const rawId = id.replace('jikan-', '');
    const [full, chars] = await Promise.all([
      fetchJson<{ data?: JikanAnime }>(`https://api.jikan.moe/v4/anime/${encodeURIComponent(rawId)}/full`),
      fetchJson<{ data?: Array<{ character: { name: string }; voice_actors?: Array<{ language: string; person: { name: string } }> }> }>(
        `https://api.jikan.moe/v4/anime/${encodeURIComponent(rawId)}/characters`
      ),
    ]);
    if (!full?.data) return res.status(404).json({ error: 'Anime not found' });
    const base = mapJikanAnime(full.data);
    const cast = (chars?.data || [])
      .slice(0, 10)
      .map((c) => c.voice_actors?.find((v) => v.language === 'English' || v.language === 'Japanese')?.person.name || c.character.name)
      .filter(Boolean);
    const epCount = Math.min(full.data.episodes || 12, 100);
    const episodes: EpisodeInfo[] = Array.from({ length: epCount }, (_, idx) => ({
      season: 1,
      episode: idx + 1,
      title: `Episode ${idx + 1}`,
      runtimeMin: base.runtimeMin,
    }));
    const enriched: MediaItem = {
      ...base,
      cast: Array.from(new Set(cast)),
      totalSeasons: 1,
      totalEpisodes: full.data.episodes || episodes.length,
      episodes,
    };
    setCached(cacheKey, enriched);
    return res.json(enriched);
  }

  if (id.startsWith('tmdb-') && TMDB_KEY) {
    const isTv = id.startsWith('tmdb-tv-');
    const rawId = id.replace(/^tmdb-(movie|tv)-/, '');
    const appendParts = isTv
      ? 'credits,videos,external_ids,season/1,season/2,season/3,season/4,season/5'
      : 'credits,videos,external_ids';
    const data = await fetchJson<
      Record<string, unknown> & {
        id: number;
        title?: string;
        name?: string;
        overview?: string;
        runtime?: number;
        episode_run_time?: number[];
        poster_path?: string;
        backdrop_path?: string;
        release_date?: string;
        first_air_date?: string;
        original_language?: string;
        vote_average?: number;
        popularity?: number;
        number_of_seasons?: number;
        number_of_episodes?: number;
        genres?: Array<{ id?: number; name: string }>;
        production_companies?: Array<{ name: string }>;
        external_ids?: { imdb_id?: string };
        credits?: {
          cast?: Array<{ name: string }>;
          crew?: Array<{ job: string; name: string }>;
        };
        videos?: {
          results?: Array<{ site: string; type: string; key: string }>;
        };
        belongs_to_collection?: {
          id: number;
          name: string;
          poster_path?: string;
          backdrop_path?: string;
        } | null;
      }
    >(
      `https://api.themoviedb.org/3/${isTv ? 'tv' : 'movie'}/${encodeURIComponent(rawId)}?api_key=${encodeURIComponent(TMDB_KEY)}&append_to_response=${appendParts}`
    );
    if (!data) return res.status(404).json({ error: 'Title not found' });
    const genres = (data.genres || []).map((g) => g.name);
    const isAnime =
      isTv &&
      data.original_language === 'ja' &&
      (data.genres || []).some((g) => g.id === 16 || g.name.toLowerCase() === 'animation');
    const cast = (data.credits?.cast || []).slice(0, 12).map((c) => c.name);
    const directors = (data.credits?.crew || [])
      .filter((c) => c.job === 'Director' || c.job === 'Creator' || c.job === 'Executive Producer')
      .slice(0, 4)
      .map((c) => c.name);
    const trailer = (data.videos?.results || []).find((v) => v.site === 'YouTube' && v.type === 'Trailer');
    const overview = data.overview || '';
    const defaultRuntime = data.runtime || data.episode_run_time?.[0] || (isAnime ? 24 : isTv ? 45 : 115);

    const episodes: EpisodeInfo[] = [];
    if (isTv) {
      for (let sNum = 1; sNum <= 5; sNum++) {
        const seasonObj = data[`season/${sNum}`] as
          | {
              episodes?: Array<{
                season_number?: number;
                episode_number?: number;
                name?: string;
                air_date?: string;
                runtime?: number | null;
                overview?: string;
              }>;
            }
          | undefined;
        if (!Array.isArray(seasonObj?.episodes)) continue;
        for (const ep of seasonObj.episodes) {
          episodes.push({
            season: ep.season_number || sNum,
            episode: ep.episode_number || 1,
            title: ep.name || `Episode ${ep.episode_number || 1}`,
            airDate: ep.air_date || undefined,
            runtimeMin: ep.runtime || defaultRuntime,
            overview: ep.overview || undefined,
          });
        }
      }
    }

    const enriched: MediaItem = {
      id,
      title: data.title || data.name || 'Untitled',
      type: isAnime ? 'anime' : isTv ? 'tv' : 'movie',
      year: Number((data.release_date || data.first_air_date || '2024').slice(0, 4)) || 2024,
      runtimeMin: defaultRuntime,
      rating: Number((data.vote_average || 0).toFixed(1)),
      popularity: Math.round(data.popularity || 50),
      genres: genres.length ? genres : ['Drama'],
      overview,
      posterUrl: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : undefined,
      backdropUrl: data.backdrop_path ? `https://image.tmdb.org/t/p/w1280${data.backdrop_path}` : undefined,
      cast,
      directors: Array.from(new Set(directors)),
      studio: data.production_companies?.[0]?.name,
      trailerUrl: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : undefined,
      triggerWarnings: inferTriggerWarnings(overview, genres),
      tmdbId: String(data.id),
      imdbId: data.external_ids?.imdb_id,
      totalSeasons: data.number_of_seasons,
      totalEpisodes: data.number_of_episodes,
      episodes: episodes.length > 0 ? episodes : undefined,
      collectionId: data.belongs_to_collection ? String(data.belongs_to_collection.id) : undefined,
      collectionName: data.belongs_to_collection?.name || undefined,
      sourceProvider: 'tmdb',
    };
    setCached(cacheKey, enriched);
    return res.json(enriched);
  }

  if (id.startsWith('itunes-')) {
    const topMovies = await discoverItunesTopMovies();
    const match = topMovies.find((m) => m.id === id);
    if (match) {
      setCached(cacheKey, match);
      return res.json(match);
    }
  }

  return res.status(404).json({ error: 'Details not available for this entry' });
});

app.get('/api/catalog/collection', async (req: Request, res: Response) => {
  const id = String(req.query.id || '').trim();
  if (!id || !/^\d+$/.test(id)) {
    return res.status(400).json({ error: 'Valid numeric collection id required' });
  }
  if (!TMDB_KEY) {
    return res.status(404).json({ error: 'TMDB not configured' });
  }

  const cacheKey = `collection:${id}`;
  const cached = getCached<{ id: string; name: string; parts: MediaItem[] }>(cacheKey);
  if (cached) return res.json(cached);

  const data = await fetchJson<{
    id: number;
    name?: string;
    parts?: Array<NonNullable<TmdbListResult['results']>[number]>;
  }>(`https://api.themoviedb.org/3/collection/${encodeURIComponent(id)}?api_key=${encodeURIComponent(TMDB_KEY)}`);

  if (!data || !Array.isArray(data.parts)) {
    return res.status(404).json({ error: 'Collection not found' });
  }

  const parts = data.parts
    .map((p) => {
      const mapped = mapTmdbItem({ ...p, media_type: 'movie' }, 'movie');
      return {
        ...mapped,
        collectionId: String(data.id),
        collectionName: data.name || undefined,
      };
    })
    .sort((a, b) => (a.year || 9999) - (b.year || 9999));

  const payload = {
    id: String(data.id),
    name: data.name || 'Collection',
    parts,
  };
  setCached(cacheKey, payload);
  return res.json(payload);
});

app.get('/api/catalog/schedule', async (_req: Request, res: Response) => {
  const cacheKey = 'schedule:upcoming';
  const cached = getCached<ScheduleEntry[]>(cacheKey);
  if (cached) return res.json({ entries: cached });

  const today = new Date().toISOString().slice(0, 10);
  const [tvSched, animeSched] = await Promise.allSettled([
    fetchJson<
      Array<{
        id: number;
        name: string;
        season: number;
        number: number;
        airdate: string;
        airtime?: string;
        show: TvMazeShow;
      }>
    >(`https://api.tvmaze.com/schedule?country=US&date=${today}`),
    fetchJson<{ data?: JikanAnime[] }>('https://api.jikan.moe/v4/schedules?limit=12'),
  ]);

  const entries: ScheduleEntry[] = [];
  if (tvSched.status === 'fulfilled' && Array.isArray(tvSched.value)) {
    for (const row of tvSched.value.slice(0, 20)) {
      if (!row.show?.name) continue;
      entries.push({
        id: `sched-tv-${row.id}`,
        itemId: slugId('tvmaze', row.show.id),
        title: row.show.name,
        type: 'tv',
        episodeLabel: `S${String(row.season || 1).padStart(2, '0')}E${String(row.number || 1).padStart(2, '0')}`,
        episodeTitle: row.name || 'New Episode',
        airDate: row.airdate || today,
        airTime: row.airtime || undefined,
        posterUrl: row.show.image?.medium,
        network: row.show.network?.name || row.show.webChannel?.name,
      });
    }
  }
  if (animeSched.status === 'fulfilled' && Array.isArray(animeSched.value?.data)) {
    for (const a of animeSched.value.data.slice(0, 12)) {
      entries.push({
        id: `sched-anime-${a.mal_id}`,
        itemId: slugId('jikan', a.mal_id),
        title: a.title_english || a.title,
        type: 'anime',
        episodeLabel: 'New Ep',
        episodeTitle: a.studios?.[0]?.name ? `Airing via ${a.studios[0].name}` : 'Weekly simulcast',
        airDate: today,
        posterUrl: a.images?.jpg?.image_url,
        network: a.studios?.[0]?.name,
      });
    }
  }

  setCached(cacheKey, entries);
  return res.json({ entries });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' || __filename.endsWith('server.js');
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NightReel server listening on http://localhost:${PORT} (TMDB: ${TMDB_KEY ? 'configured' : 'public feeds'})`);
  });
}

startServer();
