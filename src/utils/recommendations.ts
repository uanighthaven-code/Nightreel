import type { ImportedList, MediaItem, MediaType, Profile, ProfileItemState } from '../types';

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
  limit = 24,
  importedLists: ImportedList[] = []
): Recommendation[] {
  const rand = mulberry32(seed * 2654435761);
  const genreWeights = new Map<string, number>();
  const genreExamples = new Map<string, string>();
  const listGenreSource = new Map<string, string>();
  const importedItemSources = new Map<string, string[]>();
  const typeWeights = new Map<MediaType, number>();
  const seenFranchises = new Set<string>();
  const decadeWeights = new Map<number, number>();
  let hasSignal = false;

  if (profile?.favoriteGenres?.length) {
    for (const g of profile.favoriteGenres) {
      genreWeights.set(g.toLowerCase(), (genreWeights.get(g.toLowerCase()) || 0) + 2.6);
      hasSignal = true;
    }
  }

  // Learn taste from imported external & community lists (IMDb, Letterboxd, Trakt, TMDB)
  for (const list of importedLists) {
    const seenInList = new Set<string>();
    for (const item of list.items || []) {
      if (seenInList.has(item.id)) continue;
      seenInList.add(item.id);
      const existingSources = importedItemSources.get(item.id) || [];
      if (!existingSources.includes(list.name)) {
        existingSources.push(list.name);
        importedItemSources.set(item.id, existingSources);
      }
      hasSignal = true;
      typeWeights.set(item.type, (typeWeights.get(item.type) || 0) + 0.32);
      if (item.year && item.year >= 1970) {
        const decade = Math.floor(item.year / 10) * 10;
        decadeWeights.set(decade, (decadeWeights.get(decade) || 0) + 0.22);
      }
      for (const g of item.genres || []) {
        const key = g.toLowerCase();
        genreWeights.set(key, (genreWeights.get(key) || 0) + 0.45);
        if (!listGenreSource.has(key)) listGenreSource.set(key, list.name);
      }
    }
  }

  for (const state of Object.values(itemStates)) {
    const sign =
      state.status === 'dismissed' || (typeof state.rating === 'number' && state.rating <= 4)
        ? -3.8
        : state.loved || (typeof state.rating === 'number' && state.rating >= 8)
        ? 3.4
        : state.priority === 'high'
        ? 2.4
        : state.status === 'completed' || state.status === 'watching'
        ? 1.5
        : 0.7;

    if (sign > 0) {
      hasSignal = true;
      typeWeights.set(state.type, (typeWeights.get(state.type) || 0) + sign * 0.4);
      if (state.year && state.year >= 1970) {
        const decade = Math.floor(state.year / 10) * 10;
        decadeWeights.set(decade, (decadeWeights.get(decade) || 0) + sign * 0.3);
      }
    }
    if (state.status === 'completed' || state.status === 'dismissed') {
      seenFranchises.add(franchiseKey(state.title));
    }
    for (const g of state.genres || []) {
      const key = g.toLowerCase();
      genreWeights.set(key, (genreWeights.get(key) || 0) + sign);
      if (sign >= 2.2 && state.title && !genreExamples.has(key)) {
        genreExamples.set(key, state.title);
      }
    }
  }

  const scored: Recommendation[] = [];
  const usedIds = new Set<string>();

  for (const item of catalog) {
    if (usedIds.has(item.id)) continue;
    const state = itemStates[item.id];
    if (state?.status === 'completed' || state?.status === 'dismissed') continue;
    usedIds.add(item.id);

    let score = (item.rating || 6.5) * 0.72;
    let bestGenre = '';
    let bestGenreScore = 0;
    let exampleTitle = '';
    let matchedListGenre = '';

    for (const g of item.genres || []) {
      const key = g.toLowerCase();
      const w = genreWeights.get(key) || 0;
      score += Math.min(4.8, w * 0.85);
      if (w > bestGenreScore) {
        bestGenreScore = w;
        bestGenre = g;
        exampleTitle = genreExamples.get(key) || '';
        matchedListGenre = listGenreSource.get(key) || '';
      }
    }

    const listHits = importedItemSources.get(item.id) || [];
    const fromImportedList = listHits[0] || '';
    if (listHits.length > 0) {
      score += 2.3 + Math.min(3.3, (listHits.length - 1) * 1.15);
    }

    // Format & era gentle affinity
    score += Math.min(1.8, Math.max(-1.0, (typeWeights.get(item.type) || 0) * 0.25));
    if (item.year && item.year >= 1970) {
      const decade = Math.floor(item.year / 10) * 10;
      score += Math.min(1.0, (decadeWeights.get(decade) || 0) * 0.18);
    }

    // Prefer items with crisp artwork
    if (item.backdropUrl) score += 0.35;
    if (item.posterUrl) score += 0.25;

    if (state?.priority === 'high') score += 2.2;
    if (state?.status === 'watchlist') score += 0.8;
    if (profile?.preferredMaxRuntime && item.runtimeMin > 0 && item.runtimeMin <= profile.preferredMaxRuntime) {
      score += 0.9;
    }

    const fk = franchiseKey(item.title);
    if (seenFranchises.has(fk)) score -= 3.8;

    const isFresh = bestGenreScore <= 0 && !state && !fromImportedList;
    score += rand() * 1.9 + (isFresh ? 0.55 : 0);

    let reason = 'Fresh discovery outside your usual rotation';
    if (state?.priority === 'high') {
      reason = 'High priority on your watchlist';
    } else if (state?.status === 'watchlist') {
      reason = 'Saved in your watchlist — ready tonight';
    } else if (listHits.length >= 2) {
      reason = `In ${listHits.length} of your lists · ${listHits[0]}`;
    } else if (fromImportedList) {
      reason = `From ${fromImportedList}`;
    } else if (exampleTitle && bestGenre) {
      reason = `Because you liked ${exampleTitle} · ${bestGenre}`;
    } else if (matchedListGenre && bestGenre) {
      reason = `Matches ${matchedListGenre} · ${bestGenre}`;
    } else if (bestGenre && bestGenreScore > 0) {
      reason = hasSignal
        ? `Matches your taste for ${bestGenre}`
        : `Strong ${bestGenre} pick for tonight`;
    } else if (item.rating >= 8.3) {
      reason = `Critically acclaimed · ${item.rating.toFixed(1)}/10`;
    } else if (item.type === 'anime') {
      reason = 'Standout anime worth trying tonight';
    } else if (item.year >= new Date().getFullYear() - 1) {
      reason = `Trending ${item.year} release`;
    }

    scored.push({ item, score, reason });
  }

  scored.sort((a, b) => b.score - a.score);

  // Enforce anti-franchise-spam and blend in fresh discoveries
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
      finalPicks[Math.min(finalPicks.length - 1, 5)] = candidate;
    }
  }

  return finalPicks.slice(0, limit);
}

export interface TasteProfileSummary {
  topGenres: Array<{ genre: string; score: number }>;
  preferredType: MediaType | null;
  avgRated: number | null;
  ratedCount: number;
  lovedCount: number;
  completedCount: number;
  watchlistCount: number;
  hasSignals: boolean;
}

export function computeTasteProfile(
  itemStates: Record<string, ProfileItemState>,
  profile: Profile | null,
  importedLists: ImportedList[] = []
): TasteProfileSummary {
  const genreScores = new Map<string, number>();
  const typeCounts = new Map<MediaType, number>();
  let ratedSum = 0;
  let ratedCount = 0;
  let lovedCount = 0;
  let completedCount = 0;
  let watchlistCount = 0;

  for (const g of profile?.favoriteGenres || []) {
    genreScores.set(g, (genreScores.get(g) || 0) + 2);
  }

  for (const list of importedLists) {
    for (const item of list.items || []) {
      typeCounts.set(item.type, (typeCounts.get(item.type) || 0) + 0.35);
      for (const g of item.genres || []) {
        genreScores.set(g, (genreScores.get(g) || 0) + 0.35);
      }
    }
  }

  for (const st of Object.values(itemStates)) {
    if (st.status === 'completed') completedCount += 1;
    if (st.status === 'watchlist' || st.status === 'watching') watchlistCount += 1;
    if (st.loved) lovedCount += 1;
    if (typeof st.rating === 'number' && st.rating > 0) {
      ratedSum += st.rating;
      ratedCount += 1;
    }
    const w =
      st.status === 'dismissed'
        ? -2
        : st.loved || (typeof st.rating === 'number' && st.rating >= 8)
        ? 3
        : st.priority === 'high'
        ? 2
        : st.status === 'completed' || st.status === 'watching'
        ? 1.2
        : 0.6;
    if (w > 0) {
      typeCounts.set(st.type, (typeCounts.get(st.type) || 0) + w);
    }
    for (const g of st.genres || []) {
      genreScores.set(g, (genreScores.get(g) || 0) + w);
    }
  }

  const topGenres = Array.from(genreScores.entries())
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([genre, score]) => ({ genre, score }));

  const topTypeEntry = Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1])[0];

  return {
    topGenres,
    preferredType: topTypeEntry ? topTypeEntry[0] : null,
    avgRated: ratedCount > 0 ? Number((ratedSum / ratedCount).toFixed(1)) : null,
    ratedCount,
    lovedCount,
    completedCount,
    watchlistCount,
    hasSignals:
      topGenres.length > 0 ||
      completedCount > 0 ||
      lovedCount > 0 ||
      ratedCount > 0 ||
      importedLists.length > 0,
  };
}

export interface BrowseShelf {
  id: string;
  title: string;
  subtitle: string;
  items: MediaItem[];
  seeAllFilter?: { type?: MediaType | 'all'; minRating?: number; hiddenGemsOnly?: boolean; sortBy?: 'trending' | 'rating' | 'newest' | 'runtime' };
}

export function buildBrowseShelves(catalog: MediaItem[]): BrowseShelf[] {
  const dedupe = (list: MediaItem[], max = 14) => {
    const seen = new Set<string>();
    const out: MediaItem[] = [];
    for (const it of list) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      out.push(it);
      if (out.length >= max) break;
    }
    return out;
  };

  const movies = dedupe(catalog.filter((c) => c.type === 'movie'));
  const tvShows = dedupe(catalog.filter((c) => c.type === 'tv'));
  const anime = dedupe(catalog.filter((c) => c.type === 'anime'));
  const acclaimed = dedupe(
    [...catalog].filter((c) => c.rating >= 8.0).sort((a, b) => b.rating - a.rating)
  );
  const hiddenGems = dedupe(
    [...catalog]
      .filter((c) => c.rating >= 7.5 && (c.popularity ?? 50) <= 82)
      .sort((a, b) => b.rating - a.rating)
  );
  const quickPicks = dedupe(
    catalog.filter((c) =>
      c.type === 'movie'
        ? c.runtimeMin > 0 && c.runtimeMin <= 105
        : c.runtimeMin > 0 && c.runtimeMin <= 36
    )
  );

  const shelves: BrowseShelf[] = [];
  if (movies.length > 0) {
    shelves.push({
      id: 'movies',
      title: 'Trending movies',
      subtitle: 'Popular features and top-rated picks in rotation',
      items: movies,
      seeAllFilter: { type: 'movie' },
    });
  }
  if (tvShows.length > 0) {
    shelves.push({
      id: 'tv',
      title: 'Series worth starting',
      subtitle: 'Bingeable dramas, comedies, and limited series',
      items: tvShows,
      seeAllFilter: { type: 'tv' },
    });
  }
  if (anime.length > 0) {
    shelves.push({
      id: 'anime',
      title: 'Standout anime',
      subtitle: 'Fan-favorite and critically loved Japanese animation',
      items: anime,
      seeAllFilter: { type: 'anime' },
    });
  }
  if (acclaimed.length >= 4) {
    shelves.push({
      id: 'acclaimed',
      title: 'Critically acclaimed',
      subtitle: 'Highest-rated titles across movies, TV, and anime (8.0+)',
      items: acclaimed,
      seeAllFilter: { minRating: 8, sortBy: 'rating' },
    });
  }
  if (hiddenGems.length >= 4) {
    shelves.push({
      id: 'gems',
      title: 'Hidden gems',
      subtitle: 'High ratings without dominating the mainstream feed',
      items: hiddenGems,
      seeAllFilter: { hiddenGemsOnly: true },
    });
  }
  if (quickPicks.length >= 4) {
    shelves.push({
      id: 'quick',
      title: 'Quick tonight watches',
      subtitle: 'Snappy episodes and tighter features for weeknights',
      items: quickPicks,
      seeAllFilter: { sortBy: 'runtime' },
    });
  }

  return shelves;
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

const BOILERPLATE_OVERVIEWS = /^(no synopsis available yet|feature film from the live|custom entry saved)/i;

/**
 * Extracts a crisp, readable 1-sentence story pitch suitable for media cards
 * without truncating mid-word or surfacing generic placeholder copy.
 */
export function makeStoryHook(overview?: string | null, maxLen = 96): string {
  const cleaned = (overview || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || BOILERPLATE_OVERVIEWS.test(cleaned)) return '';
  // Take first sentence if it reads cleanly and isn't overly short
  const sentenceMatch = cleaned.match(/^(.{24,}?[.!?])(\s|$)/);
  const candidate = sentenceMatch ? sentenceMatch[1].trim() : cleaned;
  if (candidate.length <= maxLen) return candidate;
  const slice = candidate.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const trimmed = lastSpace > Math.floor(maxLen * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${trimmed.replace(/[,;:\s-]+$/, '')}…`;
}

export interface Top10Chart {
  type: MediaType;
  label: string;
  items: MediaItem[];
}

export function buildTop10Charts(catalog: MediaItem[]): Top10Chart[] {
  const scoreRank = (item: MediaItem) => {
    const pop = Math.min(120, item.popularity ?? 50);
    const rating = item.rating || 6.5;
    const recentBoost = item.year >= new Date().getFullYear() - 2 ? 12 : 0;
    return pop * 0.65 + rating * 8.5 + recentBoost;
  };

  const makeChart = (type: MediaType, label: string): Top10Chart => {
    const seen = new Set<string>();
    const ranked = catalog
      .filter((c) => c.type === type && Boolean(c.posterUrl || c.backdropUrl))
      .sort((a, b) => scoreRank(b) - scoreRank(a))
      .filter((c) => {
        const key = franchiseKey(c.title) || c.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 10);
    return { type, label, items: ranked };
  };

  return [
    makeChart('movie', 'Movies'),
    makeChart('tv', 'TV Shows'),
    makeChart('anime', 'Anime'),
  ].filter((chart) => chart.items.length >= 3);
}

export function buildBecauseYouWatchedShelves(
  catalog: MediaItem[],
  itemStates: Record<string, ProfileItemState>,
  maxShelves = 2
): BrowseShelf[] {
  const anchors = Object.values(itemStates)
    .filter(
      (s) =>
        s.status === 'completed' ||
        s.status === 'watching' ||
        s.loved ||
        (typeof s.rating === 'number' && s.rating >= 7)
    )
    .sort((a, b) => {
      const score = (x: ProfileItemState) =>
        (x.loved ? 10 : 0) +
        (typeof x.rating === 'number' ? x.rating : 5) +
        (x.status === 'watching' ? 2.5 : x.status === 'completed' ? 1.5 : 0);
      const diff = score(b) - score(a);
      return diff !== 0 ? diff : b.updatedAt.localeCompare(a.updatedAt);
    });

  const shelves: BrowseShelf[] = [];
  const usedAnchorFks = new Set<string>();

  for (const anchor of anchors) {
    if (shelves.length >= maxShelves) break;
    const anchorFk = franchiseKey(anchor.title);
    if (!anchorFk || usedAnchorFks.has(anchorFk)) continue;
    const anchorGenres = new Set((anchor.genres || []).map((g) => g.toLowerCase()));
    if (anchorGenres.size === 0) continue;

    const scored = catalog
      .filter((item) => {
        if (item.id === anchor.itemId) return false;
        if (franchiseKey(item.title) === anchorFk) return false;
        const st = itemStates[item.id];
        if (st?.status === 'completed' || st?.status === 'dismissed') return false;
        return true;
      })
      .map((item) => {
        const sharedGenres = (item.genres || []).filter((g) => anchorGenres.has(g.toLowerCase()));
        if (sharedGenres.length === 0) return { item, score: 0 };
        let score = sharedGenres.length * 3.0 + (item.rating || 6.5) * 0.45;
        if (item.type === anchor.type) score += 1.4;
        if (anchor.year && item.year && Math.abs(item.year - anchor.year) <= 10) score += 0.8;
        return { item, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);

    const seenFk = new Set<string>();
    const items: MediaItem[] = [];
    for (const entry of scored) {
      const fk = franchiseKey(entry.item.title);
      if (seenFk.has(fk)) continue;
      seenFk.add(fk);
      items.push(entry.item);
      if (items.length >= 12) break;
    }

    if (items.length >= 4) {
      usedAnchorFks.add(anchorFk);
      shelves.push({
        id: `because-${anchor.itemId}`,
        title: `Because you watched ${anchor.title}`,
        subtitle: `Similar ${(anchor.genres || []).slice(0, 2).join(' & ')} energy`,
        items,
      });
    }
  }

  return shelves;
}

interface VibeShelfDef {
  id: string;
  title: string;
  subtitle: string;
  pattern: RegExp;
  genres?: string[];
  typeOnly?: MediaType;
}

const VIBE_SHELF_DEFS: VibeShelfDef[] = [
  {
    id: 'vibe-heist',
    title: 'Heists, capers & clever schemes',
    subtitle: 'Sharp con artists, impossible jobs, and double-crosses',
    pattern: /\b(heist|robbery|theft|thief|con artist|caper|vault|crew|mastermind|scam|steal|swindle|casino|spy|espionage|covert|undercover|syndicate)\b/i,
    genres: ['crime'],
  },
  {
    id: 'vibe-timeloop',
    title: 'Time loops & mind-benders',
    subtitle: 'Twisty timelines, paradoxes, and reality-warping puzzles',
    pattern: /\b(time|loop|memory|memories|dream|simulation|reality|parallel|multiverse|dimension|paradox|amnesia|mind|consciousness|quantum|secret|mystery|puzzle|twist)\b/i,
  },
  {
    id: 'vibe-cozy-scifi',
    title: 'Wonder & sci-fi worlds',
    subtitle: 'Inventive futures, strange frontiers, and cosmic journeys',
    pattern: /\b(space|planet|galaxy|starship|alien|robot|android|future|colony|mars|orbit|voyage|sci-fi|portal|cyber)\b/i,
    genres: ['sci-fi', 'sci-fi & fantasy'],
  },
  {
    id: 'vibe-late-night',
    title: 'Late-night thrillers',
    subtitle: 'Tense mysteries, dangerous secrets, and edge-of-seat twists',
    pattern: /\b(murder|killer|detective|investigat|stalker|missing|disappear|kidnap|conspiracy|assassin|thriller|noir|suspect|hunt|haunt|curse)\b/i,
    genres: ['thriller', 'mystery', 'horror'],
  },
  {
    id: 'vibe-comfort',
    title: 'Comfort & feel-good laughs',
    subtitle: 'Easy, warm watches when you want to unwind without stress',
    pattern: /\b(friend|family|funny|comedy|laugh|warm|heart|love|wedding|school|neighbor|bakery|music|dream|adventure|kind|charm)\b/i,
    genres: ['comedy', 'family', 'romance'],
  },
  {
    id: 'vibe-survival',
    title: 'Survival & high stakes',
    subtitle: 'Against-the-odds escapes, wilderness perils, and tough choices',
    pattern: /\b(survive|survival|apocalypse|outbreak|island|stranded|escape|trap|wilderness|disaster|war|battle|zombie|infected|rescue)\b/i,
  },
];

export function buildVibeMicroShelves(catalog: MediaItem[], minItems = 4): BrowseShelf[] {
  const shelves: BrowseShelf[] = [];
  for (const def of VIBE_SHELF_DEFS) {
    const matches = catalog.filter((item) => {
      if (def.typeOnly && item.type !== def.typeOnly) return false;
      const hay = `${item.title} ${item.overview}`;
      const kwHit = def.pattern.test(hay);
      const genreHit = def.genres
        ? item.genres.some((g) => def.genres!.includes(g.toLowerCase()))
        : false;
      return kwHit || (def.id !== 'vibe-timeloop' && genreHit);
    });
    const deduped: MediaItem[] = [];
    const seen = new Set<string>();
    for (const m of matches.sort((a, b) => (b.rating || 0) - (a.rating || 0))) {
      const key = franchiseKey(m.title) || m.id;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(m);
      if (deduped.length >= 12) break;
    }
    if (deduped.length >= minItems) {
      shelves.push({
        id: def.id,
        title: def.title,
        subtitle: def.subtitle,
        items: deduped,
      });
    }
  }
  return shelves;
}
