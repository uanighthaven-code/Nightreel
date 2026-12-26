import type { ProfileItemState } from '../types';

export interface WatchStats {
  totalSaved: number;
  watchlistCount: number;
  watchingCount: number;
  completedCount: number;
  episodesWatched: number;
  totalMinutes: number;
  totalHours: number;
  currentStreak: number;
  longestStreak: number;
  averageRating: number | null;
  topGenres: Array<{ label: string; count: number }>;
  topMoods: Array<{ label: string; count: number }>;
  decadeBreakdown: Array<{ label: string; count: number }>;
  lovedTitles: ProfileItemState[];
}

export interface ProfileComparison {
  bothWant: ProfileItemState[];
  bothSeen: ProfileItemState[];
  onlyA: ProfileItemState[];
  onlyB: ProfileItemState[];
}

export function formatTimestamp(seconds?: number): string {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function parseTimestamp(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  if (parts.length === 1) return Math.floor(parts[0]);
  if (parts.length === 2) return Math.floor(parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return undefined;
}

export function computeStreaks(isoDates: string[], todayIso = new Date().toISOString().slice(0, 10)): {
  currentStreak: number;
  longestStreak: number;
} {
  const uniqueDays = Array.from(new Set(isoDates.map((d) => d.slice(0, 10)).filter(Boolean))).sort();
  if (uniqueDays.length === 0) return { currentStreak: 0, longestStreak: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const prev = Date.parse(`${uniqueDays[i - 1]}T00:00:00Z`);
    const curr = Date.parse(`${uniqueDays[i]}T00:00:00Z`);
    const diffDays = Math.round((curr - prev) / 86400000);
    if (diffDays === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else if (diffDays > 1) {
      run = 1;
    }
  }

  const lastDay = uniqueDays[uniqueDays.length - 1];
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  const lastMs = Date.parse(`${lastDay}T00:00:00Z`);
  const gapFromToday = Math.round((todayMs - lastMs) / 86400000);

  if (gapFromToday > 1) {
    return { currentStreak: 0, longestStreak: longest };
  }

  let current = 1;
  for (let i = uniqueDays.length - 2; i >= 0; i--) {
    const prev = Date.parse(`${uniqueDays[i]}T00:00:00Z`);
    const next = Date.parse(`${uniqueDays[i + 1]}T00:00:00Z`);
    if (Math.round((next - prev) / 86400000) === 1) {
      current += 1;
    } else {
      break;
    }
  }

  return { currentStreak: current, longestStreak: longest };
}

export function computeWatchStats(
  itemsMap: Record<string, ProfileItemState>,
  watchDates: string[] = []
): WatchStats {
  const items = Object.values(itemsMap);
  const genreMap = new Map<string, number>();
  const moodMap = new Map<string, number>();
  const decadeMap = new Map<string, number>();

  let watchlistCount = 0;
  let watchingCount = 0;
  let completedCount = 0;
  let episodesWatched = 0;
  let totalMinutes = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  const lovedTitles: ProfileItemState[] = [];

  for (const item of items) {
    if (item.status === 'watchlist') watchlistCount += 1;
    if (item.status === 'watching') watchingCount += 1;
    if (item.status === 'completed') completedCount += 1;

    const epCount = Object.values(item.watchedEpisodes || {}).filter(Boolean).length;
    episodesWatched += epCount;

    if (item.status === 'completed') {
      totalMinutes += item.type === 'movie'
        ? item.runtimeMin || 110
        : Math.max(1, epCount) * (item.runtimeMin || 35);
    } else if (epCount > 0) {
      totalMinutes += epCount * (item.runtimeMin || 35);
    }

    if (typeof item.rating === 'number' && item.rating >= 1) {
      ratingSum += item.rating;
      ratingCount += 1;
    }

    if (item.loved) lovedTitles.push(item);

    if (item.status !== 'dismissed') {
      for (const g of item.genres || []) {
        genreMap.set(g, (genreMap.get(g) || 0) + 1);
      }
      if (item.reactionMood) {
        moodMap.set(item.reactionMood, (moodMap.get(item.reactionMood) || 0) + 1);
      }
      if (item.year) {
        const decade = `${Math.floor(item.year / 10) * 10}s`;
        decadeMap.set(decade, (decadeMap.get(decade) || 0) + 1);
      }
    }
  }

  const allDates = [
    ...watchDates,
    ...items.filter((i) => i.completedAt).map((i) => i.completedAt as string),
  ];
  const { currentStreak, longestStreak } = computeStreaks(allDates);

  return {
    totalSaved: items.filter((i) => i.status !== 'dismissed').length,
    watchlistCount,
    watchingCount,
    completedCount,
    episodesWatched,
    totalMinutes,
    totalHours: Number((totalMinutes / 60).toFixed(1)),
    currentStreak,
    longestStreak,
    averageRating: ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(1)) : null,
    topGenres: Array.from(genreMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, count]) => ({ label, count })),
    topMoods: Array.from(moodMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({ label, count })),
    decadeBreakdown: Array.from(decadeMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 6)
      .map(([label, count]) => ({ label, count })),
    lovedTitles: lovedTitles.sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 8),
  };
}

export function compareProfiles(
  mapA: Record<string, ProfileItemState>,
  mapB: Record<string, ProfileItemState>
): ProfileComparison {
  const bothWant: ProfileItemState[] = [];
  const bothSeen: ProfileItemState[] = [];
  const onlyA: ProfileItemState[] = [];
  const onlyB: ProfileItemState[] = [];

  const allIds = new Set([...Object.keys(mapA), ...Object.keys(mapB)]);
  for (const id of allIds) {
    const a = mapA[id];
    const b = mapB[id];
    const aWants = a && (a.status === 'watchlist' || a.status === 'watching');
    const bWants = b && (b.status === 'watchlist' || b.status === 'watching');
    const aSeen = a && a.status === 'completed';
    const bSeen = b && b.status === 'completed';

    if (aWants && bWants) {
      bothWant.push(a);
    } else if (aSeen && bSeen) {
      bothSeen.push(a);
    } else if (aWants && !bWants && !bSeen) {
      onlyA.push(a);
    } else if (bWants && !aWants && !aSeen) {
      onlyB.push(b);
    }
  }

  const byPriority = (x: ProfileItemState, y: ProfileItemState) => {
    const rank = { high: 0, normal: 1, someday: 2 };
    return rank[x.priority] - rank[y.priority];
  };

  return {
    bothWant: bothWant.sort(byPriority),
    bothSeen,
    onlyA: onlyA.sort(byPriority),
    onlyB: onlyB.sort(byPriority),
  };
}

export interface EpisodeProgress {
  watched: number;
  total: number;
  percent: number;
}

export function computeEpisodeProgress(
  state?: ProfileItemState,
  item?: { type: string; totalEpisodes?: number; episodes?: Array<unknown> }
): EpisodeProgress | null {
  const mediaType = item?.type || state?.type;
  if (!mediaType || mediaType === 'movie') return null;

  const watched = Object.values(state?.watchedEpisodes || {}).filter(Boolean).length;
  const knownTotal = item?.totalEpisodes || item?.episodes?.length || state?.totalEpisodes || 0;
  if (watched === 0 && knownTotal === 0) return null;

  const total = state?.status === 'completed' && knownTotal > 0
    ? knownTotal
    : Math.max(knownTotal, watched);
  const effectiveWatched = state?.status === 'completed' && total > 0 ? total : watched;
  const percent = total > 0 ? Math.min(100, Math.round((effectiveWatched / total) * 100)) : 0;

  return { watched: effectiveWatched, total, percent };
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export interface BingeMath {
  totalEpisodes: number;
  watchedEpisodes: number;
  remainingEpisodes: number;
  avgRuntimeMin: number;
  remainingMinutes: number;
  formattedTotal: string;
  daysAtPace: (epsPerDay: number) => number;
}

export function computeBingeMath(
  item: { type: string; runtimeMin: number; totalEpisodes?: number; episodes?: Array<{ runtimeMin?: number }> },
  state?: ProfileItemState
): BingeMath | null {
  if (item.type === 'movie') return null;
  const epList = item.episodes || [];
  const watched = Object.values(state?.watchedEpisodes || {}).filter(Boolean).length;
  const totalEpisodes = item.totalEpisodes || epList.length || state?.totalEpisodes || 0;
  if (totalEpisodes <= 0) return null;

  const avgRuntimeMin =
    epList.length > 0
      ? Math.round(
          epList.reduce((sum, ep) => sum + (ep.runtimeMin || item.runtimeMin || (item.type === 'anime' ? 24 : 45)), 0) /
            epList.length
        )
      : item.runtimeMin || (item.type === 'anime' ? 24 : 45);

  const remainingEpisodes = Math.max(0, state?.status === 'completed' ? 0 : totalEpisodes - watched);
  const remainingMinutes = remainingEpisodes * avgRuntimeMin;

  return {
    totalEpisodes,
    watchedEpisodes: Math.min(totalEpisodes, watched),
    remainingEpisodes,
    avgRuntimeMin,
    remainingMinutes,
    formattedTotal: formatDurationMinutes(remainingMinutes),
    daysAtPace: (epsPerDay: number) =>
      remainingEpisodes === 0 || epsPerDay <= 0 ? 0 : Math.ceil(remainingEpisodes / epsPerDay),
  };
}

export interface JournalEntry {
  itemId: string;
  title: string;
  type: 'movie' | 'tv' | 'anime';
  episodeLabel?: string;
  mood?: string;
  note?: string;
  rating?: number;
}

export interface JournalDay {
  date: string;
  day: number;
  entries: JournalEntry[];
}

export function buildMonthlyJournal(
  itemsMap: Record<string, ProfileItemState>,
  year: number,
  monthIndex: number
): JournalDay[] {
  const monthStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const dayBuckets = new Map<string, JournalEntry[]>();

  const pushEntry = (isoDate: string, entry: JournalEntry) => {
    const dayKey = isoDate.slice(0, 10);
    if (!dayKey.startsWith(monthStr)) return;
    const list = dayBuckets.get(dayKey) || [];
    list.push(entry);
    dayBuckets.set(dayKey, list);
  };

  for (const state of Object.values(itemsMap)) {
    if (state.completedAt) {
      pushEntry(state.completedAt, {
        itemId: state.itemId,
        title: state.title,
        type: state.type,
        mood: state.reactionMood,
        note: state.notes?.trim() ? state.notes.trim().split('\n')[0] : undefined,
        rating: state.rating,
      });
    }

    for (const [epKey, epMeta] of Object.entries(state.episodeNotes || {})) {
      if (!epMeta?.updatedAt) continue;
      const [s, e] = epKey.split('-');
      const hasNote = Boolean(epMeta.note?.trim());
      if (!hasNote && !epMeta.timestampSec) continue;
      pushEntry(epMeta.updatedAt, {
        itemId: state.itemId,
        title: state.title,
        type: state.type,
        episodeLabel: s && e ? `S${s} E${e}` : undefined,
        mood: state.reactionMood,
        note: hasNote ? epMeta.note.trim() : undefined,
      });
    }
  }

  return Array.from(dayBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, entries]) => ({
      date,
      day: Number(date.slice(8, 10)),
      entries,
    }));
}

