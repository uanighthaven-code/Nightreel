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

async function discoverTmdb(type: string, page = 1): Promise<MediaItem[]> {
  if (!TMDB_KEY) return [];
  const safePage = Math.max(1, Math.min(8, page));
  if (type === 'all') {
    const [movies, tv, anime] = await Promise.all([
      discoverTmdb('movie', safePage),
      discoverTmdb('tv', safePage),
      discoverTmdb('anime', safePage),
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
    return merged.slice(0, 110);
  }
  const paths =
    type === 'movie'
      ? [
          `/trending/movie/week?page=${safePage}`,
          `/movie/now_playing?page=${safePage}`,
          `/movie/popular?page=${safePage}`,
          `/movie/top_rated?page=${safePage}`,
        ]
      : type === 'tv'
      ? [
          `/trending/tv/week?page=${safePage}`,
          `/tv/on_the_air?page=${safePage}`,
          `/tv/popular?page=${safePage}`,
          `/tv/top_rated?page=${safePage}`,
        ]
      : [
          `/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=${safePage}`,
          `/discover/tv?with_genres=16&with_original_language=ja&sort_by=vote_average.desc&vote_count.gte=250&page=${safePage}`,
        ];
  const pages = await Promise.all(
    paths.map((pathUrl) => {
      const sep = pathUrl.includes('?') ? '&' : '?';
      return fetchJson<TmdbListResult>(
        `https://api.themoviedb.org/3${pathUrl}${sep}api_key=${encodeURIComponent(TMDB_KEY)}`
      );
    })
  );
  const seen = new Set<string>();
  const out: MediaItem[] = [];
  const fallback: 'tv' | 'movie' = type === 'tv' || type === 'anime' ? 'tv' : 'movie';
  for (const data of pages) {
    if (!data?.results) continue;
    for (const r of data.results) {
      if (r.media_type === 'person') continue;
      const mapped = mapTmdbItem(r, fallback);
      if (seen.has(mapped.id)) continue;
      seen.add(mapped.id);
      out.push(mapped);
    }
  }
  return out.slice(0, 60);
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

async function discoverTvMaze(page = 1): Promise<{ tv: MediaItem[]; anime: MediaItem[] }> {
  const start = Math.max(0, (page - 1) * 3);
  const pageIndices = [start, start + 1, start + 2];
  const pages = await Promise.all(
    pageIndices.map((idx) => fetchJson<TvMazeShow[]>(`https://api.tvmaze.com/shows?page=${idx}`))
  );
  const all = pages.flatMap((p) => (Array.isArray(p) ? p : []));
  const seen = new Set<number>();
  const unique = all.filter((s) => {
    if (!s?.id || seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });

  const minWeight = page === 1 ? 65 : 35;
  const tv = unique
    .filter((s) => (s.weight ?? 0) >= minWeight && s.image?.medium && !(s.genres || []).includes('Anime'))
    .sort((a, b) => (b.rating?.average || 0) - (a.rating?.average || 0))
    .slice(0, 30)
    .map(mapTvMazeShow);

  const anime = unique
    .filter((s) => (s.genres || []).includes('Anime') && s.image?.medium)
    .sort((a, b) => (b.rating?.average || 0) - (a.rating?.average || 0))
    .slice(0, 18)
    .map(mapTvMazeShow);

  return { tv, anime };
}

async function discoverJikan(page = 1): Promise<MediaItem[]> {
  const safePage = Math.max(1, Math.min(8, page));
  const data = await fetchJson<{ data?: JikanAnime[] }>(
    `https://api.jikan.moe/v4/top/anime?page=${safePage}&limit=20&filter=bypopularity`,
    3500
  );
  if (Array.isArray(data?.data) && data.data.length > 0) {
    return data.data.map(mapJikanAnime);
  }
  return [];
}

const ITUNES_DISCOVER_TERMS_BY_PAGE: Record<number, string[]> = {
  1: ['thriller', 'sci-fi'],
  2: ['heist', 'mystery', 'animation'],
  3: ['comedy', 'horror', 'adventure'],
  4: ['classic', 'drama', 'action'],
  5: ['fantasy', 'crime', 'romance'],
  6: ['documentary', 'space', 'war'],
  7: ['superhero', 'noir', 'family'],
  8: ['indie', 'music', 'survival'],
};

async function discoverItunesTopMovies(): Promise<MediaItem[]> {
  const cacheKey = 'itunes:topmovies';
  const cached = getCached<MediaItem[]>(cacheKey);
  if (cached) return cached;

  const rss = await fetchJson<{ feed?: { entry?: ItunesRssEntry[] } }>(
    'https://itunes.apple.com/us/rss/topmovies/limit=40/json',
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

async function discoverItunesMovies(term = 'matrix', limit = 8): Promise<MediaItem[]> {
  const data = await fetchJson<{ results?: ItunesMovie[] }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=US&media=movie&entity=movie&limit=${limit}`,
    4500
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

async function discoverItunesByPage(page = 1): Promise<MediaItem[]> {
  const safePage = Math.max(1, Math.min(8, page));
  const terms = ITUNES_DISCOVER_TERMS_BY_PAGE[safePage] || ['movie'];
  const jobs: Array<Promise<MediaItem[]>> = [];
  if (safePage === 1) {
    jobs.push(discoverItunesTopMovies());
  }
  for (const t of terms) {
    jobs.push(discoverItunesMovies(t, safePage === 1 ? 10 : 12));
  }
  const results = await Promise.allSettled(jobs);
  const seen = new Set<string>();
  const out: MediaItem[] = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const item of r.value) {
      const key = item.title.toLowerCase();
      if (seen.has(item.id) || seen.has(key)) continue;
      seen.add(item.id);
      seen.add(key);
      out.push(item);
    }
  }
  return out;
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
  const rawPage = Number(req.query.page || 1);
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.min(8, Math.floor(rawPage))) : 1;
  const cacheKey = `discover:${type}:p${page}`;
  const cached = getCached<{ items: MediaItem[]; hasMore: boolean }>(cacheKey);
  if (cached) {
    return res.json({
      items: cached.items,
      page,
      hasMore: cached.hasMore,
      tmdbConfigured: Boolean(TMDB_KEY),
      cached: true,
    });
  }

  let items: MediaItem[] = [];
  if (TMDB_KEY) {
    items = await discoverTmdb(type, page);
  }

  if (items.length < 6) {
    const needTvMaze = type === 'all' || type === 'tv' || type === 'anime';
    const needJikan = type === 'all' || type === 'anime';
    const needMovies = type === 'all' || type === 'movie';

    const [tvMazeRes, jikanRes, moviesRes] = await Promise.allSettled([
      needTvMaze ? discoverTvMaze(page) : Promise.resolve({ tv: [], anime: [] }),
      needJikan ? discoverJikan(page) : Promise.resolve([]),
      needMovies ? discoverItunesByPage(page) : Promise.resolve([]),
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
    items = merged.slice(0, 96);
  }

  const hasMore = page < 8 && items.length >= 10;
  setCached(cacheKey, { items, hasMore });
  return res.json({ items, page, hasMore, tmdbConfigured: Boolean(TMDB_KEY), cached: false });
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
    >(`https://api.tvmaze.com/schedule?country=US&date=${today}`, 2500),
    fetchJson<{ data?: JikanAnime[] }>('https://api.jikan.moe/v4/schedules?limit=12', 2500),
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

  if (entries.length > 0) {
    setCached(cacheKey, entries);
  }
  return res.json({ entries });
});

// ---------------------------------------------------------------------------
// Curated Community Lists & External List Importer (IMDb / Letterboxd / Trakt / TMDB / CSV)
// ---------------------------------------------------------------------------

interface CuratedListPath {
  path: string;
  type: 'movie' | 'tv';
}

interface CuratedListDef {
  id: string;
  name: string;
  sourceLabel: string;
  category: 'All-Time' | 'Movies' | 'Series & Anime' | 'Mood & Genre';
  description: string;
  tmdbPaths: CuratedListPath[];
  fallbackType: 'movie' | 'tv' | 'anime';
}

const CURATED_LIST_DEFS: CuratedListDef[] = [
  {
    id: 'imdb-top-movies',
    name: 'Top Rated Movies',
    sourceLabel: 'Global Consensus',
    category: 'All-Time',
    description: 'Highest-rated movies with 2,500+ audience votes',
    tmdbPaths: [
      { path: '/movie/top_rated?page=1', type: 'movie' },
      { path: '/movie/top_rated?page=2', type: 'movie' },
    ],
    fallbackType: 'movie',
  },
  {
    id: 'imdb-top-tv',
    name: 'Top Rated TV Series',
    sourceLabel: 'Global TV Charts',
    category: 'All-Time',
    description: 'All-time acclaimed scripted series with 1,200+ votes',
    tmdbPaths: [
      { path: '/discover/tv?sort_by=vote_average.desc&vote_count.gte=1200&without_genres=16&page=1', type: 'tv' },
      { path: '/discover/tv?sort_by=vote_average.desc&vote_count.gte=1200&without_genres=16&page=2', type: 'tv' },
    ],
    fallbackType: 'tv',
  },
  {
    id: 'trending-week',
    name: 'Trending This Week',
    sourceLabel: 'Live Buzz',
    category: 'All-Time',
    description: 'What people are watching across movies and TV right now',
    tmdbPaths: [
      { path: '/trending/movie/week?page=1', type: 'movie' },
      { path: '/trending/tv/week?page=1', type: 'tv' },
    ],
    fallbackType: 'movie',
  },
  {
    id: 'top-anime',
    name: 'Top Rated Anime',
    sourceLabel: 'Anime Rankings',
    category: 'Series & Anime',
    description: 'Highest-rated Japanese anime series loved worldwide',
    tmdbPaths: [
      { path: '/discover/tv?with_genres=16&with_original_language=ja&sort_by=vote_average.desc&vote_count.gte=500&page=1', type: 'tv' },
      { path: '/discover/tv?with_genres=16&with_original_language=ja&sort_by=vote_average.desc&vote_count.gte=500&page=2', type: 'tv' },
    ],
    fallbackType: 'anime',
  },
  {
    id: 'modern-masterpieces',
    name: 'Modern Classics (2015+)',
    sourceLabel: 'Audience Favorites',
    category: 'Movies',
    description: 'Standout acclaimed films released since 2015',
    tmdbPaths: [
      { path: '/discover/movie?primary_release_date.gte=2015-01-01&vote_count.gte=3000&sort_by=vote_average.desc&page=1', type: 'movie' },
      { path: '/discover/movie?primary_release_date.gte=2015-01-01&vote_count.gte=3000&sort_by=vote_average.desc&page=2', type: 'movie' },
    ],
    fallbackType: 'movie',
  },
  {
    id: 'award-dramas',
    name: 'Prestige Dramas',
    sourceLabel: 'Critics Picks',
    category: 'Movies',
    description: 'Deeply compelling, critically acclaimed dramatic films',
    tmdbPaths: [
      { path: '/discover/movie?with_genres=18&without_genres=16,35&vote_count.gte=2500&sort_by=vote_average.desc&page=1', type: 'movie' },
      { path: '/discover/movie?with_genres=18&without_genres=16,35&vote_count.gte=2500&sort_by=vote_average.desc&page=2', type: 'movie' },
    ],
    fallbackType: 'movie',
  },
  {
    id: 'action-spectacle',
    name: 'High-Octane Action',
    sourceLabel: 'Crowd Pleasers',
    category: 'Movies',
    description: 'Explosive, fast-paced blockbusters and stunt classics',
    tmdbPaths: [
      { path: '/discover/movie?with_genres=28&vote_count.gte=3000&sort_by=vote_average.desc&page=1', type: 'movie' },
      { path: '/discover/movie?with_genres=28&vote_count.gte=3000&sort_by=vote_average.desc&page=2', type: 'movie' },
    ],
    fallbackType: 'movie',
  },
  {
    id: 'family-animation',
    name: 'Animated Gems & Family',
    sourceLabel: 'All Ages',
    category: 'Series & Anime',
    description: 'Beloved animated movies and heartwarming family watches',
    tmdbPaths: [
      { path: '/discover/movie?with_genres=16,10751&vote_count.gte=1500&sort_by=vote_average.desc&page=1', type: 'movie' },
      { path: '/discover/movie?with_genres=16,10751&vote_count.gte=1500&sort_by=vote_average.desc&page=2', type: 'movie' },
    ],
    fallbackType: 'movie',
  },
  {
    id: 'mind-bending-scifi',
    name: 'Mind-Bending Sci-Fi',
    sourceLabel: 'Genre Hall of Fame',
    category: 'Mood & Genre',
    description: 'Top sci-fi & mystery movies and series with big twists',
    tmdbPaths: [
      { path: '/discover/movie?with_genres=878&vote_count.gte=2000&sort_by=vote_average.desc&page=1', type: 'movie' },
      { path: '/discover/tv?with_genres=10765,9648&vote_count.gte=500&sort_by=vote_average.desc&page=1', type: 'tv' },
    ],
    fallbackType: 'movie',
  },
  {
    id: 'crime-thrillers',
    name: 'Crime & Noir Thrillers',
    sourceLabel: 'Genre Hall of Fame',
    category: 'Mood & Genre',
    description: 'Sharp mysteries, heists, and gripping crime dramas',
    tmdbPaths: [
      { path: '/discover/movie?with_genres=80,53&vote_count.gte=2000&sort_by=vote_average.desc&page=1', type: 'movie' },
      { path: '/discover/tv?with_genres=80,9648&vote_count.gte=800&sort_by=vote_average.desc&page=1', type: 'tv' },
    ],
    fallbackType: 'movie',
  },
  {
    id: 'comfort-feel-good',
    name: 'Beloved Feel-Good',
    sourceLabel: 'Crowd Pleasers',
    category: 'Mood & Genre',
    description: 'Warm, funny, rewatchable comedy & uplifting hits',
    tmdbPaths: [
      { path: '/discover/movie?with_genres=35&without_genres=27&vote_count.gte=2000&sort_by=vote_average.desc&page=1', type: 'movie' },
      { path: '/discover/movie?with_genres=10751&without_genres=27&vote_count.gte=2000&sort_by=vote_average.desc&page=1', type: 'movie' },
    ],
    fallbackType: 'movie',
  },
  {
    id: 'horror-cult',
    name: 'Acclaimed Horror',
    sourceLabel: 'Dark & Twisted',
    category: 'Mood & Genre',
    description: 'Highest-rated psychological, supernatural, and cult horror',
    tmdbPaths: [
      { path: '/discover/movie?with_genres=27&vote_count.gte=1500&sort_by=vote_average.desc&page=1', type: 'movie' },
      { path: '/discover/movie?with_genres=27&vote_count.gte=1500&sort_by=vote_average.desc&page=2', type: 'movie' },
    ],
    fallbackType: 'movie',
  },
];

const ALLOWED_LIST_HOSTS = new Set([
  'imdb.com',
  'www.imdb.com',
  'm.imdb.com',
  'letterboxd.com',
  'www.letterboxd.com',
  'trakt.tv',
  'www.trakt.tv',
  'themoviedb.org',
  'www.themoviedb.org',
]);

function detectListSource(hostname: string): 'imdb' | 'letterboxd' | 'trakt' | 'tmdb' | 'text' {
  const h = hostname.toLowerCase();
  if (h.includes('imdb.com')) return 'imdb';
  if (h.includes('letterboxd.com')) return 'letterboxd';
  if (h.includes('trakt.tv')) return 'trakt';
  if (h.includes('themoviedb.org')) return 'tmdb';
  return 'text';
}

function isAllowedListUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_LIST_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchAllowlistedHtml(startUrl: URL): Promise<{ ok: boolean; status: number; text: string }> {
  let current = startUrl;
  for (let hop = 0; hop < 3; hop++) {
    try {
      const res = await fetch(current.toString(), {
        redirect: 'manual',
        signal: AbortSignal.timeout(5500),
        headers: {
          'Accept': 'text/html,application/xhtml+xml,text/csv,application/json',
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return { ok: false, status: res.status, text: '' };
        const nextUrl = isAllowedListUrl(new URL(loc, current).toString());
        if (!nextUrl) return { ok: false, status: 403, text: '' };
        current = nextUrl;
        continue;
      }
      const rawText = await res.text();
      return { ok: res.ok, status: res.status, text: rawText.slice(0, 750_000) };
    } catch {
      return { ok: false, status: 0, text: '' };
    }
  }
  return { ok: false, status: 310, text: '' };
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function extractEntriesFromText(rawText: string): {
  imdbIds: string[];
  titles: Array<{ title: string; year?: number }>;
  isCsv: boolean;
  totalFound: number;
} {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const lines = cleaned
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const imdbIdSet = new Set<string>();
  const titles: Array<{ title: string; year?: number }> = [];
  const seenTitles = new Set<string>();

  if (lines.length === 0) return { imdbIds: [], titles: [], isCsv: false, totalFound: 0 };

  // Detect IMDb / Letterboxd CSV export headers (after stripping UTF-8 BOM)
  const headerCols = parseCsvLine(lines[0]).map((c) => c.replace(/^\uFEFF/, '').trim().toLowerCase());
  const constIdx = headerCols.indexOf('const');
  const titleIdx = headerCols.indexOf('title') !== -1 ? headerCols.indexOf('title') : headerCols.indexOf('name');
  const yearIdx = headerCols.indexOf('year');
  const looksCsv = titleIdx !== -1 || constIdx !== -1;

  if (looksCsv && lines.length > 1) {
    for (const line of lines.slice(1, 250)) {
      const cols = parseCsvLine(line);
      if (constIdx !== -1) {
        const cid = (cols[constIdx] || '').trim();
        if (/^tt\d{6,9}$/.test(cid)) {
          imdbIdSet.add(cid);
          continue;
        }
      }
      if (titleIdx !== -1) {
        const t = (cols[titleIdx] || '').trim();
        if (!t || t.length < 2) continue;
        const yr = yearIdx !== -1 ? Number(cols[yearIdx]) : undefined;
        const key = `${t.toLowerCase()}|${yr || ''}`;
        if (!seenTitles.has(key)) {
          seenTitles.add(key);
          titles.push({ title: t, year: yr && yr >= 1900 && yr <= 2100 ? yr : undefined });
        }
      }
    }
    return {
      imdbIds: Array.from(imdbIdSet),
      titles,
      isCsv: true,
      totalFound: imdbIdSet.size + titles.length,
    };
  }

  // Otherwise parse IMDb tt-IDs and/or plain title lines
  for (const m of cleaned.matchAll(/\b(tt\d{6,9})\b/g)) {
    imdbIdSet.add(m[1]);
  }
  for (const line of lines.slice(0, 150)) {
    if (line.startsWith('http://') || line.startsWith('https://')) continue;
    const stripped = line
      .replace(/^\d+[\).\s-]+/, '')
      .replace(/\btt\d{6,9}\b/g, '')
      .trim();
    if (stripped.length < 2) continue;
    const ym = stripped.match(/^(.*?)\s*\((\d{4})\)\s*$/);
    const title = (ym ? ym[1] : stripped).trim();
    const year = ym ? Number(ym[2]) : undefined;
    if (title.length < 2 || title.length > 120) continue;
    const key = `${title.toLowerCase()}|${year || ''}`;
    if (!seenTitles.has(key)) {
      seenTitles.add(key);
      titles.push({ title, year });
    }
  }
  return {
    imdbIds: Array.from(imdbIdSet),
    titles,
    isCsv: false,
    totalFound: imdbIdSet.size + titles.length,
  };
}

function extractEntriesFromHtml(html: string): {
  pageTitle: string;
  imdbIds: string[];
  titles: Array<{ title: string; year?: number }>;
  totalFound: number;
} {
  const titleMatch = html.match(/<title[^>]*>([^<]{2,120})<\/title>/i);
  const pageTitle = titleMatch
    ? stripHtml(titleMatch[1])
        .replace(/\s*[-|–]\s*(IMDb|Letterboxd|Trakt|The Movie Database).*$/i, '')
        .trim()
    : '';

  const imdbIdSet = new Set<string>();
  const titles: Array<{ title: string; year?: number }> = [];
  const seenTitles = new Set<string>();

  // 1. Prefer structured JSON-LD ItemList (used by IMDb lists & charts)
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(m[1]);
      const candidates = Array.isArray(parsed) ? parsed : [parsed];
      for (const obj of candidates) {
        const list = obj?.itemListElement;
        if (!Array.isArray(list)) continue;
        for (const el of list) {
          const item = el?.item || el;
          const urlStr = String(item?.url || '');
          const tt = urlStr.match(/(tt\d{6,9})/);
          if (tt) imdbIdSet.add(tt[1]);
          const name = typeof item?.name === 'string' ? item.name.trim() : '';
          if (name && name.length >= 2) {
            const key = name.toLowerCase();
            if (!seenTitles.has(key)) {
              seenTitles.add(key);
              titles.push({ title: name });
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 2. Only fall back to HTML regex extraction if JSON-LD returned nothing (avoids header/footer promo links)
  if (imdbIdSet.size === 0 && titles.length === 0) {
    for (const m of html.matchAll(/\/title\/(tt\d{6,9})/g)) {
      imdbIdSet.add(m[1]);
    }
    for (const m of html.matchAll(/data-item-name="([^"]{2,100})"/g)) {
      const clean = stripHtml(m[1]);
      const ym = clean.match(/^(.*?)\s*\((\d{4})\)$/);
      const title = (ym ? ym[1] : clean).trim();
      const year = ym ? Number(ym[2]) : undefined;
      const key = title.toLowerCase();
      if (title.length >= 2 && !seenTitles.has(key)) {
        seenTitles.add(key);
        titles.push({ title, year });
      }
    }
  }

  return {
    pageTitle,
    imdbIds: Array.from(imdbIdSet),
    titles,
    totalFound: imdbIdSet.size + titles.length,
  };
}

async function resolveImdbIdToMedia(imdbId: string): Promise<MediaItem | null> {
  if (!TMDB_KEY) return null;
  const data = await fetchJson<{
    movie_results?: Array<{
      id: number; title?: string; overview?: string; poster_path?: string;
      backdrop_path?: string; release_date?: string; vote_average?: number;
      popularity?: number; genre_ids?: number[]; original_language?: string;
    }>;
    tv_results?: Array<{
      id: number; name?: string; overview?: string; poster_path?: string;
      backdrop_path?: string; first_air_date?: string; vote_average?: number;
      popularity?: number; genre_ids?: number[]; original_language?: string;
    }>;
  }>(
    `https://api.themoviedb.org/3/find/${encodeURIComponent(imdbId)}?external_source=imdb_id&api_key=${encodeURIComponent(TMDB_KEY)}`,
    4500
  );
  if (data?.movie_results?.[0]) {
    return { ...mapTmdbItem(data.movie_results[0], 'movie'), imdbId };
  }
  if (data?.tv_results?.[0]) {
    return { ...mapTmdbItem(data.tv_results[0], 'tv'), imdbId };
  }
  return null;
}

async function resolveTitleToMedia(title: string, year?: number): Promise<MediaItem | null> {
  if (TMDB_KEY) {
    const data = await fetchJson<TmdbListResult>(
      `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(title)}&include_adult=false&api_key=${encodeURIComponent(TMDB_KEY)}`,
      4500
    );
    const candidates = (data?.results || []).filter(
      (r) => r.media_type === 'movie' || r.media_type === 'tv'
    );
    if (candidates.length > 0) {
      const match =
        (year &&
          candidates.find((c) => {
            const d = c.release_date || c.first_air_date || '';
            return Number(d.slice(0, 4)) === year;
          })) ||
        candidates[0];
      return mapTmdbItem(match, match.media_type === 'tv' ? 'tv' : 'movie');
    }
  }
  const pub = await discoverItunesMovies(title);
  return pub[0] || null;
}

app.get('/api/catalog/curated-lists', (_req: Request, res: Response) => {
  res.json({
    lists: CURATED_LIST_DEFS.map((d) => {
      const cached = getCached<MediaItem[]>(`curated:${d.id}`);
      return {
        id: d.id,
        name: d.name,
        sourceLabel: d.sourceLabel,
        category: d.category,
        description: d.description,
        count: cached?.length || (TMDB_KEY ? 32 : 24),
      };
    }),
    tmdbConfigured: Boolean(TMDB_KEY),
  });
});

app.get('/api/catalog/curated-lists/:id', async (req: Request, res: Response) => {
  const def = CURATED_LIST_DEFS.find((d) => d.id === req.params.id);
  if (!def) return res.status(404).json({ error: 'Unknown curated list' });

  const requestedLimit = Math.min(40, Math.max(12, Number(req.query.limit) || 32));
  const cacheKey = `curated:${def.id}`;
  const cached = getCached<MediaItem[]>(cacheKey);
  if (cached && cached.length >= Math.min(24, requestedLimit)) {
    return res.json({
      list: {
        id: def.id,
        name: def.name,
        sourceLabel: def.sourceLabel,
        category: def.category,
        description: def.description,
        count: Math.min(requestedLimit, cached.length),
      },
      items: cached.slice(0, requestedLimit),
    });
  }

  const out: MediaItem[] = [];
  const seen = new Set<string>();

  if (TMDB_KEY) {
    const pages = await Promise.all(
      def.tmdbPaths.map(async (entry) => {
        const sep = entry.path.includes('?') ? '&' : '?';
        const data = await fetchJson<TmdbListResult>(
          `https://api.themoviedb.org/3${entry.path}${sep}api_key=${encodeURIComponent(TMDB_KEY)}`
        );
        return { type: entry.type, results: data?.results || [] };
      })
    );

    // Interleave mixed-type lists so movies and TV shows appear evenly
    const maxLen = Math.max(0, ...pages.map((p) => p.results.length));
    for (let idx = 0; idx < maxLen; idx++) {
      for (const page of pages) {
        const r = page.results[idx];
        if (!r || r.media_type === 'person') continue;
        const explicitType: 'movie' | 'tv' =
          r.media_type === 'tv' ? 'tv' : r.media_type === 'movie' ? 'movie' : page.type;
        const mapped = mapTmdbItem(r, explicitType);
        if (!mapped.posterUrl || seen.has(mapped.id)) continue;
        seen.add(mapped.id);
        out.push(mapped);
        if (out.length >= 40) break;
      }
      if (out.length >= 40) break;
    }
  } else {
    if (def.fallbackType === 'anime') {
      const anime = await discoverJikan();
      out.push(...anime.slice(0, 24));
    } else if (def.fallbackType === 'tv') {
      const { tv } = await discoverTvMaze();
      out.push(...tv.slice(0, 24));
    } else {
      const movies = await discoverItunesTopMovies();
      out.push(...movies.slice(0, 24));
    }
  }

  if (out.length > 0) setCached(cacheKey, out);
  return res.json({
    list: {
      id: def.id,
      name: def.name,
      sourceLabel: def.sourceLabel,
      category: def.category,
      description: def.description,
      count: Math.min(requestedLimit, out.length),
    },
    items: out.slice(0, requestedLimit),
  });
});

app.post('/api/catalog/import-list', async (req: Request, res: Response) => {
  const urlStr = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText.trim() : '';
  const requestedName = typeof req.body?.listName === 'string' ? req.body.listName.trim().slice(0, 80) : '';

  if (!urlStr && !rawText) {
    return res.status(400).json({ error: 'Provide a public list URL, CSV file, or pasted titles.' });
  }

  const MAX_IMPORT_ITEMS = 40;
  let source: 'imdb' | 'letterboxd' | 'trakt' | 'tmdb' | 'csv' | 'text' = 'text';
  let listName = requestedName || 'Imported List';
  let warning: string | undefined;
  let imdbIds: string[] = [];
  let titleQueries: Array<{ title: string; year?: number }> = [];
  let directItems: MediaItem[] = [];
  let totalFound = 0;

  if (urlStr) {
    const parsedUrl = isAllowedListUrl(urlStr);
    if (!parsedUrl) {
      return res.status(400).json({
        error: 'Only public HTTPS links from IMDb, Letterboxd, Trakt, or TMDB are supported.',
      });
    }
    source = detectListSource(parsedUrl.hostname);

    // Direct TMDB list & collection API (fast & reliable)
    if (source === 'tmdb' && TMDB_KEY) {
      const listMatch = parsedUrl.pathname.match(/\/list\/(\d+)/);
      const colMatch = parsedUrl.pathname.match(/\/collection\/(\d+)/);
      if (listMatch) {
        const tmdbList = await fetchJson<{ name?: string; items?: TmdbListResult['results'] }>(
          `https://api.themoviedb.org/3/list/${encodeURIComponent(listMatch[1])}?api_key=${encodeURIComponent(TMDB_KEY)}`
        );
        if (tmdbList?.items && tmdbList.items.length > 0) {
          listName = requestedName || tmdbList.name || 'TMDB List';
          totalFound = tmdbList.items.length;
          const seen = new Set<string>();
          for (const r of tmdbList.items.slice(0, MAX_IMPORT_ITEMS)) {
            if (r.media_type === 'person') continue;
            const mapped = mapTmdbItem(r, r.media_type === 'tv' ? 'tv' : 'movie');
            if (!seen.has(mapped.id)) {
              seen.add(mapped.id);
              directItems.push(mapped);
            }
          }
        } else {
          warning = 'Could not read that TMDB list (it may be private or empty). Try pasting titles or uploading a CSV.';
        }
      } else if (colMatch) {
        const tmdbCol = await fetchJson<{ name?: string; parts?: TmdbListResult['results'] }>(
          `https://api.themoviedb.org/3/collection/${encodeURIComponent(colMatch[1])}?api_key=${encodeURIComponent(TMDB_KEY)}`
        );
        if (tmdbCol?.parts && tmdbCol.parts.length > 0) {
          listName = requestedName || tmdbCol.name || 'TMDB Collection';
          totalFound = tmdbCol.parts.length;
          const seen = new Set<string>();
          for (const r of tmdbCol.parts.slice(0, MAX_IMPORT_ITEMS)) {
            const mapped = mapTmdbItem(r, 'movie');
            if (!seen.has(mapped.id)) {
              seen.add(mapped.id);
              directItems.push(mapped);
            }
          }
        } else {
          warning = 'Could not read that TMDB collection.';
        }
      }
    }

    if (directItems.length === 0 && !warning) {
      const fetched = await fetchAllowlistedHtml(parsedUrl);
      if (!fetched.ok || !fetched.text) {
        return res.json({
          name: listName,
          source,
          sourceUrl: parsedUrl.toString(),
          items: [],
          unresolvedCount: 0,
          warning: `${source.toUpperCase()} blocked automated access (status ${fetched.status || 'timeout'}). Export the list as CSV or paste titles/IMDb IDs in the "Paste / CSV" tab for instant import.`,
        });
      }
      const extracted = extractEntriesFromHtml(fetched.text);
      totalFound = extracted.totalFound;
      imdbIds = extracted.imdbIds.slice(0, MAX_IMPORT_ITEMS);
      titleQueries = extracted.titles.slice(0, MAX_IMPORT_ITEMS);
      if (!requestedName && extracted.pageTitle) listName = extracted.pageTitle.slice(0, 80);
      if (imdbIds.length === 0 && titleQueries.length === 0) {
        warning = `${source.toUpperCase()} returned a challenge or JavaScript-only page. Export it as CSV or paste titles/IMDb IDs in the "Paste / CSV" tab instead.`;
      }
    }
  } else {
    const extracted = extractEntriesFromText(rawText);
    source = extracted.isCsv ? 'csv' : 'text';
    totalFound = extracted.totalFound;
    imdbIds = extracted.imdbIds.slice(0, MAX_IMPORT_ITEMS);
    titleQueries = extracted.titles.slice(0, MAX_IMPORT_ITEMS);
    if (imdbIds.length === 0 && titleQueries.length === 0) {
      return res.status(400).json({ error: 'No movie/TV titles or IMDb IDs (tt...) found in that text.' });
    }
  }

  const resolved: MediaItem[] = [...directItems];
  const seenIds = new Set<string>(resolved.map((i) => i.id));
  let unresolvedCount = 0;

  if (directItems.length === 0) {
    // Resolve IMDb IDs first (exact match), then title queries (capped at MAX_IMPORT_ITEMS total)
    const tasks: Array<() => Promise<MediaItem | null>> = [];
    for (const id of imdbIds) tasks.push(() => resolveImdbIdToMedia(id));
    if (imdbIds.length < MAX_IMPORT_ITEMS) {
      for (const q of titleQueries.slice(0, MAX_IMPORT_ITEMS - imdbIds.length)) {
        tasks.push(() => resolveTitleToMedia(q.title, q.year));
      }
    }

    const BATCH = 6;
    for (let i = 0; i < tasks.length; i += BATCH) {
      const slice = tasks.slice(i, i + BATCH);
      const batchRes = await Promise.all(slice.map((fn) => fn().catch(() => null)));
      for (const item of batchRes) {
        if (!item) {
          unresolvedCount += 1;
          continue;
        }
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
        resolved.push(item);
      }
    }
  }

  if (!warning && totalFound > MAX_IMPORT_ITEMS) {
    warning = `Imported the first ${resolved.length} titles (list had ${totalFound} entries; capped at ${MAX_IMPORT_ITEMS} per import for fast loading).`;
  }

  return res.json({
    name: listName,
    source,
    sourceUrl: urlStr || undefined,
    items: resolved,
    unresolvedCount,
    warning:
      warning ||
      (resolved.length === 0
        ? 'No matching titles were found. Try exporting as CSV or pasting one title per line.'
        : undefined),
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' || __filename.endsWith('server.js');
  if (!isProd) {
    process.env.DISABLE_HMR = process.env.DISABLE_HMR || 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', async (_req: Request, res: Response, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result?.code) {
            next();
            return;
          }
          const patched = result.code
            .replaceAll('await wsTransport.connect(handlers);', 'return Promise.resolve();')
            .replaceAll('wsTransport.send(data);', 'return Promise.resolve();')
            .replaceAll('await wsTransport.disconnect();', 'return Promise.resolve();');
          res.type('application/javascript').send(patched);
        } catch (err) {
          next(err);
        }
      });
    }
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
