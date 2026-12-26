import type { MediaItem, MediaType, Profile, ProfileItemState } from '../types';

export interface Recommendation {
  item: MediaItem;
  score: number;
  reason: string;
}

export interface DoubleFeaturePair {
  item: MediaItem;
  reason: string;
}

export interface TonightPickFilters {
  mood?: string;
  maxRuntimeMin?: number;
  type?: MediaType | 'all';
  unwatchedOnly: boolean;
}

/** Deterministic PRNG for Refresh shuffling */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normalize title stem to avoid franchise spam (e.g. "Dune" & "Dune: Part Two") */
export function franchiseKey(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/\b(part|chapter|season|vol|volume|episode)\s*[ivx0-9]+/gi, '')
    .replace(/[:\-–—].*$/, '')
    .replace(/\b[0-9]+\b$/, '')
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
  const words = cleaned.split(/\s+/).filter((w) => w && !['the', 'a', 'an'].includes(w));
  return words.slice(0, 2).join(' ') || cleaned;
}

export function buildRecommendations(
  catalog: MediaItem[],
  itemStates: Record<string, ProfileItemState>,
  profile: Profile | null,
  seed = 1,
  limit = 12
): Recommendation[] {
  const rand = mulberry32(seed * 2654435761);
  const genreWeights = new Map<string, number>();
  const vibeWeights = new Map<string, number>();
  const seenFranchises = new Set<string>();
  const likedTitles: string[] = [];

  if (profile?.favoriteGenres?.length) {
    for (const g of profile.favoriteGenres) {
      genreWeights.set(g.toLowerCase(), (genreWeights.get(g.toLowerCase()) || 0) + 2.5);
    }
  }

  for (const state of Object.values(itemStates)) {
    const sign =
      state.status === 'dismissed' || (typeof state.rating === 'number' && state.rating <= 4)
        ? -3.5
        : state.loved || (typeof state.rating === 'number' && state.rating >= 8)
        ? 3.2
        : state.priority === 'high'
        ? 2.2
        : state.status === 'completed' || state.status === 'watching'
        ? 1.4
        : 0.6;

    if (sign > 1.5 && state.title) likedTitles.push(state.title);
    if (state.status === 'completed' || state.status === 'dismissed') {
      seenFranchises.add(franchiseKey(state.title));
    }
    for (const g of state.genres || []) {
      const key = g.toLowerCase();
      genreWeights.set(key, (genreWeights.get(key) || 0) + sign);
    }
    for (const v of state.vibeTags || []) {
      const key = v.toLowerCase();
      vibeWeights.set(key, (vibeWeights.get(key) || 0) + (sign > 0 ? 1.2 : -1.0));
    }
  }

  const scored: Recommendation[] = [];
  const usedIds = new Set<string>();

  for (const item of catalog) {
    if (usedIds.has(item.id)) continue;
    const state = itemStates[item.id];
    if (state?.status === 'completed' || state?.status === 'dismissed') continue;
    usedIds.add(item.id);

    let score = (item.rating || 6.5) * 0.65;
    let bestGenre = '';
    let bestGenreScore = 0;

    for (const g of item.genres || []) {
      const w = genreWeights.get(g.toLowerCase()) || 0;
      score += w * 0.9;
      if (w > bestGenreScore) {
        bestGenreScore = w;
        bestGenre = g;
      }
    }

    if (state?.priority === 'high') score += 2.0;
    if (profile?.preferredMaxRuntime && item.runtimeMin > 0 && item.runtimeMin <= profile.preferredMaxRuntime) {
      score += 0.9;
    }

    const fk = franchiseKey(item.title);
    if (seenFranchises.has(fk)) score -= 3.5;

    // Slight deterministic jitter so Refresh rotates fresh picks cleanly
    const isFresh = bestGenreScore <= 0 && !state;
    score += rand() * 2.1 + (isFresh ? 0.6 : 0);

    let reason = 'Fresh discovery outside your usual rotation';
    if (state?.priority === 'high') {
      reason = 'High priority in your watchlist';
    } else if (bestGenre && bestGenreScore > 0) {
      reason = likedTitles.length
        ? `Matches ${bestGenre} picks you liked`
        : `Strong ${bestGenre} pick for your taste`;
    } else if (item.rating >= 8.2) {
      reason = `Critically praised (${item.rating.toFixed(1)}/10) fresh pick`;
    } else if (item.type === 'anime') {
      reason = 'Standout anime worth trying tonight';
    }

    scored.push({ item, score, reason });
  }

  scored.sort((a, b) => b.score - a.score);

  // Enforce anti-franchise-spam and mix ~25% fresh picks
  const finalPicks: Recommendation[] = [];
  const usedFranchises = new Set<string>();
  const freshBucket = scored.filter((s) => s.reason.toLowerCase().includes('fresh'));

  for (const rec of scored) {
    if (finalPicks.length >= limit) break;
    const fk = franchiseKey(rec.item.title);
    if (usedFranchises.has(fk)) continue;
    usedFranchises.add(fk);
    finalPicks.push(rec);
  }

  if (finalPicks.length >= 6 && freshBucket.length > 0) {
    const candidate = freshBucket.find((f) => !finalPicks.some((p) => p.item.id === f.item.id));
    if (candidate) {
      finalPicks[finalPicks.length - 1] = candidate;
    }
  }

  return finalPicks.slice(0, limit);
}

export function buildDoubleFeaturePairings(
  target: MediaItem,
  catalog: MediaItem[],
  limit = 3
): DoubleFeaturePair[] {
  const targetGenres = new Set(target.genres.map((g) => g.toLowerCase()));
  const targetDirectors = new Set(target.directors.map((d) => d.toLowerCase()));
  const targetFk = franchiseKey(target.title);

  const candidates = catalog
    .filter((c) => c.id !== target.id && franchiseKey(c.title) !== targetFk)
    .map((c) => {
      let score = c.rating * 0.4;
      let reason = `Pairs well at ${c.runtimeMin} min`;

      const sharedDirector = c.directors.find((d) => targetDirectors.has(d.toLowerCase()));
      const sharedGenre = c.genres.find((g) => targetGenres.has(g.toLowerCase()));

      if (sharedDirector) {
        score += 4.0;
        reason = `Same creator/director: ${sharedDirector}`;
      } else if (target.studio && c.studio && target.studio.toLowerCase() === c.studio.toLowerCase()) {
        score += 3.0;
        reason = `Same studio: ${c.studio}`;
      } else if (sharedGenre && Math.abs(c.year - target.year) <= 10) {
        score += 2.2;
        reason = `Shared ${sharedGenre} mood from a similar era`;
      } else if (sharedGenre) {
        score += 1.6;
        reason = `Shared ${sharedGenre} double feature`;
      } else if (c.type === target.type && c.runtimeMin > 0 && target.runtimeMin + c.runtimeMin <= 220) {
        score += 1.2;
        reason = `Balanced ${target.runtimeMin + c.runtimeMin}-min back-to-back night`;
      }

      return { item: c, score, reason };
    })
    .sort((a, b) => b.score - a.score);

  return candidates.slice(0, limit).map(({ item, reason }) => ({ item, reason }));
}

export function filterTonightPickCandidates(
  catalog: MediaItem[],
  itemStates: Record<string, ProfileItemState>,
  filters: TonightPickFilters
): MediaItem[] {
  const moodTerm = (filters.mood || '').trim().toLowerCase();
  return catalog.filter((item) => {
    const state = itemStates[item.id];
    if (filters.unwatchedOnly && (state?.status === 'completed' || state?.status === 'dismissed')) {
      return false;
    }
    if (filters.type && filters.type !== 'all' && item.type !== filters.type) {
      return false;
    }
    if (filters.maxRuntimeMin && filters.maxRuntimeMin > 0 && item.runtimeMin > filters.maxRuntimeMin) {
      return false;
    }
    if (moodTerm) {
      const hay = `${item.genres.join(' ')} ${item.overview} ${(state?.vibeTags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(moodTerm)) return false;
    }
    return true;
  });
}

export type VibeShiftMode = 'faster' | 'darker' | 'feel-good';

export interface SimilarVibeMatch {
  item: MediaItem;
  reason: string;
}

const DARK_GENRES = new Set(['horror', 'thriller', 'crime', 'mystery', 'war', 'war & politics', 'drama']);
const DARK_KEYWORDS = /\b(dark|murder|killer|blood|haunt|curse|brutal|survival|dystopia|corrupt|secret|revenge|demon|hell|nightmare|dead|death|war|crime|psycho|sinister|grim|noir|trap)\b/i;

const FEEL_GOOD_GENRES = new Set(['comedy', 'family', 'romance', 'music', 'adventure', 'animation']);
const FEEL_GOOD_KEYWORDS = /\b(love|friend|laugh|joy|dream|hope|family|warm|heart|magic|holiday|wedding|music|fun|adventure|kind|together|home|smile|celebrat|comedy|uplift|whims)\b/i;

const FAST_GENRES = new Set(['action', 'action & adventure', 'thriller', 'sci-fi', 'horror']);
const FAST_KEYWORDS = /\b(chase|heist|race|mission|escape|battle|fight|fast|explos|agent|assassin|war|survive|rescue|attack|rush|adrenaline|high-stakes|thrill)\b/i;

export function findSimilarVibeTitles(
  target: MediaItem,
  mode: VibeShiftMode,
  catalog: MediaItem[],
  limit = 4
): SimilarVibeMatch[] {
  const targetGenres = new Set(target.genres.map((g) => g.toLowerCase()));
  const targetFk = franchiseKey(target.title);
  const targetRuntime = target.runtimeMin || (target.type === 'movie' ? 115 : target.type === 'anime' ? 24 : 45);

  const scored = catalog
    .filter((c) => c.id !== target.id && franchiseKey(c.title) !== targetFk)
    .map((c) => {
      const cGenres = c.genres.map((g) => g.toLowerCase());
      const sharedGenre = c.genres.find((g) => targetGenres.has(g.toLowerCase()));
      const hay = `${c.title} ${c.overview} ${c.genres.join(' ')}`;
      const cRuntime = c.runtimeMin || (c.type === 'movie' ? 115 : c.type === 'anime' ? 24 : 45);

      let score = (c.rating || 6.5) * 0.35;
      if (sharedGenre) score += 2.2;
      if (c.type === target.type) score += 0.6;

      let reason = sharedGenre ? `Shared ${sharedGenre} edge` : `Rated ${(c.rating || 7).toFixed(1)}/10`;

      if (mode === 'faster') {
        const fastGenreHits = cGenres.filter((g) => FAST_GENRES.has(g)).length;
        const kwHit = FAST_KEYWORDS.test(hay);
        if (fastGenreHits > 0) score += fastGenreHits * 1.9;
        if (kwHit) score += 1.6;
        if (c.type === target.type && cRuntime > 0 && cRuntime < targetRuntime) {
          score += Math.min(2.2, (targetRuntime - cRuntime) / 18);
          reason = `Tighter ${cRuntime} min ${sharedGenre ? `${sharedGenre} ` : ''}pace`;
        } else if (fastGenreHits > 0) {
          reason = `Higher-energy ${c.genres.find((g) => FAST_GENRES.has(g.toLowerCase())) || 'action'} momentum`;
        } else if (kwHit) {
          reason = 'Brisk, high-stakes storyline';
        }
      } else if (mode === 'darker') {
        const darkGenreHits = cGenres.filter((g) => DARK_GENRES.has(g)).length;
        const kwHit = DARK_KEYWORDS.test(hay);
        if (darkGenreHits > 0) score += darkGenreHits * 2.1;
        if (kwHit) score += 1.8;
        if (cGenres.includes('comedy') || cGenres.includes('family')) score -= 2.2;
        if (darkGenreHits > 0) {
          reason = `Darker ${c.genres.find((g) => DARK_GENRES.has(g.toLowerCase())) || 'dramatic'} tone`;
        } else if (kwHit) {
          reason = 'Grittier stakes and atmosphere';
        }
      } else {
        const lightGenreHits = cGenres.filter((g) => FEEL_GOOD_GENRES.has(g)).length;
        const kwHit = FEEL_GOOD_KEYWORDS.test(hay);
        if (lightGenreHits > 0) score += lightGenreHits * 2.1;
        if (kwHit) score += 1.8;
        if (cGenres.includes('horror') || cGenres.includes('war')) score -= 2.5;
        if (lightGenreHits > 0) {
          reason = `Brighter ${c.genres.find((g) => FEEL_GOOD_GENRES.has(g.toLowerCase())) || 'feel-good'} energy`;
        } else if (kwHit) {
          reason = 'Warm, uplifting vibe';
        }
      }

      return { item: c, score, reason };
    })
    .sort((a, b) => b.score - a.score);

  const unique: SimilarVibeMatch[] = [];
  const seenFk = new Set<string>();
  for (const row of scored) {
    if (unique.length >= limit) break;
    const fk = franchiseKey(row.item.title);
    if (seenFk.has(fk)) continue;
    seenFk.add(fk);
    unique.push({ item: row.item, reason: row.reason });
  }
  return unique;
}

export interface FranchiseGroup {
  key: string;
  label: string;
  items: MediaItem[];
}

export function groupCatalogFranchises(catalog: MediaItem[]): FranchiseGroup[] {
  const buckets = new Map<string, { label: string; items: MediaItem[] }>();
  for (const item of catalog) {
    const key = item.collectionId ? `col-${item.collectionId}` : `fk-${franchiseKey(item.title)}`;
    if (!key || key === 'fk-') continue;
    const existing = buckets.get(key);
    const label = item.collectionName
      ? item.collectionName.replace(/\s+Collection$/i, '')
      : item.title.replace(/[:\-–—].*$/, '').trim();
    if (existing) {
      if (!existing.items.some((i) => i.id === item.id)) {
        existing.items.push(item);
      }
    } else {
      buckets.set(key, { label: label || item.title, items: [item] });
    }
  }
  return Array.from(buckets.entries())
    .filter(([, g]) => g.items.length >= 2)
    .map(([key, g]) => ({
      key,
      label: g.label,
      items: g.items.sort((a, b) => (a.year || 9999) - (b.year || 9999)),
    }))
    .sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label));
}

