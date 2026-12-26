import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_SOURCES,
  DEFAULT_SOURCE_SETTINGS,
  buildSourceUrl,
  getNextSourceId,
  isSafeHttpUrl,
  pickBestDefaultSourceId,
} from './sources';
import {
  buildDoubleFeaturePairings,
  buildRecommendations,
  filterTonightPickCandidates,
  franchiseKey,
} from './recommendations';
import { DEFAULT_DISCOVER_FILTERS, filterCatalog } from './filters';
import {
  compareProfiles,
  computeStreaks,
  computeWatchStats,
  formatTimestamp,
  parseTimestamp,
} from './stats';
import {
  createEmptyStore,
  decodeSnapshotHash,
  encodeSnapshotHash,
  hashPin,
  validateAndParseBackup,
  verifyPin,
} from './backup';
import type { MediaItem, ProfileItemState } from '../types';

const sampleCatalog: MediaItem[] = [
  {
    id: 'tmdb-movie-1',
    title: 'Arrival',
    type: 'movie',
    year: 2016,
    runtimeMin: 116,
    rating: 8.1,
    popularity: 72,
    genres: ['Sci-Fi', 'Drama'],
    overview: 'A linguist communicates with mysterious alien visitors.',
    cast: ['Amy Adams', 'Jeremy Renner'],
    directors: ['Denis Villeneuve'],
    studio: 'Paramount',
    triggerWarnings: [],
    tmdbId: '329865',
    sourceProvider: 'tmdb',
  },
  {
    id: 'tmdb-movie-2',
    title: 'Blade Runner 2049',
    type: 'movie',
    year: 2017,
    runtimeMin: 164,
    rating: 8.0,
    popularity: 85,
    genres: ['Sci-Fi', 'Thriller'],
    overview: 'A blade runner uncovers a buried secret.',
    cast: ['Ryan Gosling', 'Harrison Ford'],
    directors: ['Denis Villeneuve'],
    studio: 'Warner Bros',
    triggerWarnings: [],
    tmdbId: '335984',
    sourceProvider: 'tmdb',
  },
  {
    id: 'jikan-10',
    title: 'Cowboy Bebop',
    type: 'anime',
    year: 1998,
    runtimeMin: 24,
    rating: 8.8,
    popularity: 68,
    genres: ['Sci-Fi', 'Action'],
    overview: 'Bounty hunters cruise space.',
    cast: ['Steve Blum'],
    directors: ['Shinichiro Watanabe'],
    studio: 'Sunrise',
    triggerWarnings: [],
    malId: '1',
    sourceProvider: 'jikan',
  },
  {
    id: 'tvmaze-99',
    title: 'Arrival: The Series',
    type: 'tv',
    year: 2025,
    runtimeMin: 45,
    rating: 7.4,
    popularity: 40,
    genres: ['Drama', 'Mystery'],
    overview: 'Spinoff series.',
    cast: ['Guest Star'],
    directors: ['Jane Doe'],
    triggerWarnings: [],
    tvmazeId: '99',
    sourceProvider: 'tvmaze',
  },
];

function makeState(overrides: Partial<ProfileItemState> & { itemId: string; title: string }): ProfileItemState {
  const now = '2026-12-20T12:00:00Z';
  return {
    type: 'movie',
    genres: ['Sci-Fi'],
    status: 'watchlist',
    priority: 'normal',
    vibeTags: [],
    loved: false,
    notes: '',
    episodeNotes: {},
    watchedEpisodes: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test('sources: blocks unsafe schemes and cycles past disabled sources', () => {
  assert.equal(isSafeHttpUrl('https://vidlink.pro/movie/123'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,hi'), false);

  const built = buildSourceUrl(BUILT_IN_SOURCES[0], sampleCatalog[0]);
  assert.equal(built.rawUrl, 'https://vidprime.top/movie/329865');

  const withProxy = buildSourceUrl(BUILT_IN_SOURCES[0], sampleCatalog[0], 1, 1, 'https://worker.example.com/proxy');
  assert.ok(withProxy.url.startsWith('https://worker.example.com/proxy/'));

  const next = getNextSourceId('vidlink', {
    ...DEFAULT_SOURCE_SETTINGS,
    disabledSourceIds: ['vidfast'],
  });
  assert.equal(next, 'vidsrc-cc');

  const imdbOnlyItem: MediaItem = {
    ...sampleCatalog[3],
    tmdbId: undefined,
    imdbId: 'tt0903747',
  };
  assert.equal(pickBestDefaultSourceId(imdbOnlyItem, DEFAULT_SOURCE_SETTINGS), 'vidsrc-pm');
  assert.equal(
    pickBestDefaultSourceId(sampleCatalog[0], { ...DEFAULT_SOURCE_SETTINGS, blockPopups: true }, 'vidlink'),
    'vidprime'
  );
  const superSrc = BUILT_IN_SOURCES.find((s) => s.id === 'superembed')!;
  assert.equal(buildSourceUrl(superSrc, imdbOnlyItem, 1, 1).rawUrl.includes('tmdb=1'), false);
});

test('recommendations: penalizes dismissed items and avoids franchise spam', () => {
  assert.equal(franchiseKey('Dune: Part Two'), franchiseKey('Dune'));
  const states: Record<string, ProfileItemState> = {
    'tmdb-movie-1': makeState({ itemId: 'tmdb-movie-1', title: 'Arrival', status: 'completed', loved: true, rating: 9, genres: ['Sci-Fi', 'Drama'] }),
  };
  const recs = buildRecommendations(sampleCatalog, states, null, 7, 10);
  assert.equal(recs.some((r) => r.item.id === 'tmdb-movie-1'), false);
  assert.ok(recs.length >= 2);
  assert.ok(recs[0].reason.length > 5);

  const pairs = buildDoubleFeaturePairings(sampleCatalog[0], sampleCatalog, 2);
  assert.equal(pairs[0].item.id, 'tmdb-movie-2');
  assert.ok(pairs[0].reason.includes('Denis Villeneuve'));

  const tonight = filterTonightPickCandidates(sampleCatalog, states, {
    mood: 'space',
    maxRuntimeMin: 60,
    unwatchedOnly: true,
    type: 'all',
  });
  assert.equal(tonight.length, 1);
  assert.equal(tonight[0].title, 'Cowboy Bebop');
});

test('filters: handles decade, hidden gems, and clickable credit filtering', () => {
  const nineties = filterCatalog(sampleCatalog, { ...DEFAULT_DISCOVER_FILTERS, era: '90s' });
  assert.equal(nineties.length, 1);
  assert.equal(nineties[0].title, 'Cowboy Bebop');

  const gems = filterCatalog(sampleCatalog, { ...DEFAULT_DISCOVER_FILTERS, hiddenGemsOnly: true });
  assert.ok(gems.every((g) => g.rating >= 7.5 && (g.popularity ?? 50) <= 78));

  const byDir = filterCatalog(sampleCatalog, { ...DEFAULT_DISCOVER_FILTERS, creditQuery: 'Denis Villeneuve' });
  assert.equal(byDir.length, 2);
});

test('stats: computes streaks, Year-in-Review stats, profile compare, and timestamps', () => {
  assert.equal(formatTimestamp(3725), '1:02:05');
  assert.equal(parseTimestamp('1:02:05'), 3725);
  assert.equal(parseTimestamp('14:30'), 870);

  const streaks = computeStreaks(['2026-12-23', '2026-12-24', '2026-12-25'], '2026-12-25');
  assert.equal(streaks.currentStreak, 3);
  assert.equal(streaks.longestStreak, 3);

  const mapA: Record<string, ProfileItemState> = {
    a: makeState({ itemId: 'a', title: 'Arrival', status: 'completed', rating: 9, loved: true, runtimeMin: 120, year: 2016, reactionMood: 'Mind-blown' }),
    b: makeState({ itemId: 'b', title: 'Cowboy Bebop', status: 'watchlist', priority: 'high' }),
    c: makeState({ itemId: 'c', title: 'Solo Film', status: 'watchlist' }),
  };
  const mapB: Record<string, ProfileItemState> = {
    a: makeState({ itemId: 'a', title: 'Arrival', status: 'completed' }),
    b: makeState({ itemId: 'b', title: 'Cowboy Bebop', status: 'watchlist' }),
    d: makeState({ itemId: 'd', title: 'Their Pick', status: 'watchlist' }),
  };
  const cmp = compareProfiles(mapA, mapB);
  assert.equal(cmp.bothWant.length, 1);
  assert.equal(cmp.bothSeen.length, 1);
  assert.equal(cmp.onlyA.length, 1);
  assert.equal(cmp.onlyB.length, 1);

  const stats = computeWatchStats(mapA, ['2026-12-25']);
  assert.equal(stats.completedCount, 1);
  assert.equal(stats.totalHours, 2);
  assert.equal(stats.averageRating, 9);
  assert.equal(stats.topMoods[0].label, 'Mind-blown');
});

test('backup: validates JSON, hashes PINs, and roundtrips shareable snapshots', () => {
  const empty = createEmptyStore();
  assert.equal(empty.rooms.length, 0);
  assert.equal(empty.profiles.length, 0);

  const h = hashPin('1234');
  assert.equal(verifyPin('1234', h), true);
  assert.equal(verifyPin('9999', h), false);

  const invalid = validateAndParseBackup('{"not":"valid"}');
  assert.ok(invalid.error);

  const ok = validateAndParseBackup(JSON.stringify(empty));
  assert.equal(ok.summary?.rooms, 0);

  const encoded = encodeSnapshotHash('Friday Night', [
    makeState({ itemId: 'tmdb-movie-1', title: 'Arrival', year: 2016 }),
  ]);
  const decoded = decodeSnapshotHash(encoded);
  assert.equal(decoded?.title, 'Friday Night');
  assert.equal(decoded?.items[0].title, 'Arrival');
});
