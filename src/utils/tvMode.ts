import type { MediaItem, MediaType, ProfileItemState } from '../types';
import {
  buildBecauseYouWatchedShelves,
  buildTop10Charts,
  buildVibeMicroShelves,
  type Recommendation,
} from './recommendations';

export type TvCategory = 'home' | 'movie' | 'tv' | 'anime' | 'watchlist' | 'upnext';

export interface TvRow {
  id: string;
  title: string;
  items: MediaItem[];
  showProgress?: boolean;
  ranked?: boolean;
}

export interface TvFocusState {
  row: number;
  col: number;
  rowCols: Record<number, number>;
}

function stateToFallbackMedia(st: ProfileItemState): MediaItem {
  return {
    id: st.itemId,
    title: st.title,
    type: st.type,
    year: st.year || 2024,
    runtimeMin: st.runtimeMin || 45,
    rating: st.ratingAvg || 0,
    genres: st.genres || [],
    overview: st.notes || '',
    posterUrl: st.posterUrl,
    cast: [],
    directors: [],
    triggerWarnings: [],
    tmdbId: st.tmdbId,
    imdbId: st.imdbId,
    totalEpisodes: st.totalEpisodes,
    sourceProvider: 'custom',
  };
}

function resolveItem(st: ProfileItemState, byId: Map<string, MediaItem>): MediaItem {
  const found = byId.get(st.itemId);
  if (found) {
    return {
      ...found,
      totalEpisodes: found.totalEpisodes ?? st.totalEpisodes,
    };
  }
  return stateToFallbackMedia(st);
}

export function buildTvRows(
  catalog: MediaItem[],
  itemStates: Record<string, ProfileItemState>,
  recommendations: Recommendation[],
  category: TvCategory = 'home'
): TvRow[] {
  const byId = new Map<string, MediaItem>();
  for (const item of catalog) byId.set(item.id, item);

  const upNextItems = Object.values(itemStates)
    .filter((s) => s.status === 'watching')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((s) => resolveItem(s, byId));

  const watchlistItems = Object.values(itemStates)
    .filter((s) => s.status === 'watchlist' || s.status === 'watching')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((s) => resolveItem(s, byId));

  const byType = (type: MediaType) => catalog.filter((c) => c.type === type);

  const rows: TvRow[] = [];

  if (category === 'upnext') {
    if (upNextItems.length > 0) rows.push({ id: 'upnext', title: 'Up Next', items: upNextItems, showProgress: true });
    if (watchlistItems.length > 0) rows.push({ id: 'watchlist', title: 'My Watchlist', items: watchlistItems, showProgress: true });
    return rows;
  }

  if (category === 'watchlist') {
    if (watchlistItems.length > 0) rows.push({ id: 'watchlist', title: 'My Watchlist', items: watchlistItems, showProgress: true });
    const completed = Object.values(itemStates)
      .filter((s) => s.status === 'completed')
      .sort((a, b) => (b.completedAt || b.updatedAt).localeCompare(a.completedAt || a.updatedAt))
      .map((s) => resolveItem(s, byId));
    if (completed.length > 0) rows.push({ id: 'completed', title: 'Recently Watched', items: completed, showProgress: true });
    return rows;
  }

  if (category === 'movie' || category === 'tv' || category === 'anime') {
    const filtered = byType(category);
    const label = category === 'movie' ? 'Movies' : category === 'tv' ? 'TV Shows' : 'Anime';
    if (filtered.length > 0) {
      const top10 = buildTop10Charts(filtered).find((c) => c.type === category);
      if (top10 && top10.items.length >= 3) {
        rows.push({
          id: `${category}-top10`,
          title: `Top 10 ${label}`,
          items: top10.items,
          ranked: true,
          showProgress: category !== 'movie',
        });
      }
      rows.push({ id: `${category}-trending`, title: `Trending ${label}`, items: filtered.slice(0, 18), showProgress: category !== 'movie' });
      const topRated = [...filtered].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 18);
      if (topRated.length > 1) {
        rows.push({ id: `${category}-top`, title: `Top Rated ${label}`, items: topRated, showProgress: category !== 'movie' });
      }
      const newest = [...filtered].sort((a, b) => (b.year || 0) - (a.year || 0)).slice(0, 18);
      if (newest.length > 1) {
        rows.push({ id: `${category}-new`, title: `New & Recent ${label}`, items: newest, showProgress: category !== 'movie' });
      }
      const vibes = buildVibeMicroShelves(filtered, 3).slice(0, 2);
      for (const vibe of vibes) {
        rows.push({ id: `${category}-${vibe.id}`, title: vibe.title, items: vibe.items, showProgress: category !== 'movie' });
      }
    }
    return rows;
  }

  // Home category (curated Netflix-style shelf stack)
  if (upNextItems.length > 0) {
    rows.push({ id: 'upnext', title: 'Up Next', items: upNextItems, showProgress: true });
  }
  const recItems = recommendations.map((r) => r.item);
  if (recItems.length > 0) {
    rows.push({ id: 'foryou', title: 'Picked For You', items: recItems, showProgress: true });
  }
  const top10Charts = buildTop10Charts(catalog);
  for (const chart of top10Charts) {
    rows.push({
      id: `top10-${chart.type}`,
      title: `Top 10 ${chart.label}`,
      items: chart.items,
      ranked: true,
      showProgress: chart.type !== 'movie',
    });
  }
  const becauseShelves = buildBecauseYouWatchedShelves(catalog, itemStates, 2);
  for (const shelf of becauseShelves) {
    rows.push({ id: shelf.id, title: shelf.title, items: shelf.items, showProgress: true });
  }
  const movies = byType('movie').slice(0, 18);
  if (movies.length > 0) {
    rows.push({ id: 'movies', title: 'Trending Movies', items: movies });
  }
  const tvShows = byType('tv').slice(0, 18);
  if (tvShows.length > 0) {
    rows.push({ id: 'tv', title: 'Trending TV Shows', items: tvShows, showProgress: true });
  }
  const anime = byType('anime').slice(0, 18);
  if (anime.length > 0) {
    rows.push({ id: 'anime', title: 'Popular Anime', items: anime, showProgress: true });
  }
  const vibeShelves = buildVibeMicroShelves(catalog, 4).slice(0, 3);
  for (const vibe of vibeShelves) {
    rows.push({ id: vibe.id, title: vibe.title, items: vibe.items, showProgress: true });
  }
  if (watchlistItems.length > 0) {
    rows.push({ id: 'watchlist', title: 'Saved in Watchlist', items: watchlistItems, showProgress: true });
  }

  return rows;
}

export function stepTvFocus(
  current: TvFocusState,
  dir: 'up' | 'down' | 'left' | 'right',
  rowLengths: number[]
): TvFocusState {
  if (rowLengths.length === 0) return current;
  const maxRow = rowLengths.length - 1;
  const safeRow = Math.min(Math.max(0, current.row), maxRow);
  const currentLen = Math.max(1, rowLengths[safeRow] || 1);
  const safeCol = Math.min(Math.max(0, current.col), currentLen - 1);

  if (dir === 'left') {
    const nextCol = Math.max(0, safeCol - 1);
    return { row: safeRow, col: nextCol, rowCols: { ...current.rowCols, [safeRow]: nextCol } };
  }
  if (dir === 'right') {
    const nextCol = Math.min(currentLen - 1, safeCol + 1);
    return { row: safeRow, col: nextCol, rowCols: { ...current.rowCols, [safeRow]: nextCol } };
  }
  if (dir === 'up') {
    if (safeRow === 0) return current;
    const nextRow = safeRow - 1;
    const nextLen = Math.max(1, rowLengths[nextRow] || 1);
    const savedCol = current.rowCols[nextRow] ?? safeCol;
    return {
      row: nextRow,
      col: Math.min(savedCol, nextLen - 1),
      rowCols: { ...current.rowCols, [safeRow]: safeCol },
    };
  }
  // down
  if (safeRow >= maxRow) return current;
  const nextRow = safeRow + 1;
  const nextLen = Math.max(1, rowLengths[nextRow] || 1);
  const savedCol = current.rowCols[nextRow] ?? safeCol;
  return {
    row: nextRow,
    col: Math.min(savedCol, nextLen - 1),
    rowCols: { ...current.rowCols, [safeRow]: safeCol },
  };
}
