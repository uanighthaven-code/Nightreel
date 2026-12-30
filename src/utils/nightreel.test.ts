import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_SOURCES,
  DEFAULT_SOURCE_SETTINGS,
  buildSourceUrl,
  getNextSandboxSourceId,
  getNextSourceId,
  getSandboxSources,
  isSafeHttpUrl,
  pickBestDefaultSourceId,
  pickBestSandboxSourceId,
} from './sources';
import {
  buildBecauseYouWatchedShelves,
  buildDoubleFeaturePairings,
  buildRecommendations,
  buildTop10Charts,
  buildVibeMicroShelves,
  computeTasteProfile,
  filterTonightPickCandidates,
  findSimilarVibeTitles,
  franchiseKey,
  groupCatalogFranchises,
  makeStoryHook,
} from './recommendations';
import { DEFAULT_DISCOVER_FILTERS, filterCatalog } from './filters';
import {
  buildMonthlyJournal,
  compareProfiles,
  computeBingeMath,
  computeEpisodeProgress,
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
import { buildTvRows, stepTvFocus } from './tvMode';
import type { ImportedList, MediaItem, ProfileItemState } from '../types';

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

test('new features: vibe finder, franchise grouping, episode progress, binge math, watch journal', () => {
  const richerCatalog: MediaItem[] = [
    ...sampleCatalog,
    {
      id: 'tmdb-movie-3',
      title: 'Dune',
      type: 'movie',
      year: 2021,
      runtimeMin: 155,
      rating: 8.0,
      genres: ['Sci-Fi', 'Adventure'],
      overview: 'A noble family becomes embroiled in a war for control of a desert planet.',
      cast: [],
      directors: ['Denis Villeneuve'],
      triggerWarnings: [],
      collectionId: '726871',
      collectionName: 'Dune Collection',
      sourceProvider: 'tmdb',
    },
    {
      id: 'tmdb-movie-4',
      title: 'Dune: Part Two',
      type: 'movie',
      year: 2024,
      runtimeMin: 166,
      rating: 8.5,
      genres: ['Sci-Fi', 'Adventure'],
      overview: 'Paul Atreides unites with the Fremen for revenge.',
      cast: [],
      directors: ['Denis Villeneuve'],
      triggerWarnings: [],
      collectionId: '726871',
      collectionName: 'Dune Collection',
      sourceProvider: 'tmdb',
    },
    {
      id: 'tmdb-movie-5',
      title: 'Paddington',
      type: 'movie',
      year: 2014,
      runtimeMin: 95,
      rating: 7.5,
      genres: ['Comedy', 'Family', 'Adventure'],
      overview: 'A warm, joyful story about a kind bear finding home and friends.',
      cast: [],
      directors: ['Paul King'],
      triggerWarnings: [],
      sourceProvider: 'tmdb',
    },
    {
      id: 'tmdb-movie-6',
      title: 'Se7en',
      type: 'movie',
      year: 1995,
      runtimeMin: 127,
      rating: 8.4,
      genres: ['Crime', 'Thriller', 'Mystery'],
      overview: 'A grim murder investigation hunts a sinister killer.',
      cast: [],
      directors: ['David Fincher'],
      triggerWarnings: [],
      sourceProvider: 'tmdb',
    },
  ];

  const feelGood = findSimilarVibeTitles(richerCatalog[0], 'feel-good', richerCatalog, 2);
  assert.equal(feelGood[0].item.title, 'Paddington');

  const darker = findSimilarVibeTitles(richerCatalog[0], 'darker', richerCatalog, 2);
  assert.equal(darker[0].item.title, 'Se7en');

  const faster = findSimilarVibeTitles(richerCatalog[1], 'faster', richerCatalog, 2);
  assert.ok(faster.length === 2);

  const groups = groupCatalogFranchises(richerCatalog);
  const duneGroup = groups.find((g) => g.key === 'col-726871');
  assert.ok(duneGroup);
  assert.equal(duneGroup?.items.length, 2);
  assert.equal(duneGroup?.items[0].year, 2021);
  assert.equal(duneGroup?.items[1].year, 2024);

  const show: MediaItem = { ...sampleCatalog[2], totalEpisodes: 12, runtimeMin: 25 };
  const showState = makeState({
    itemId: show.id,
    title: show.title,
    type: 'anime',
    status: 'watching',
    watchedEpisodes: { '1-1': true, '1-2': true, '1-3': true, '1-4': true },
    totalEpisodes: 12,
  });
  const prog = computeEpisodeProgress(showState, show);
  assert.deepEqual(prog, { watched: 4, total: 12, percent: 33 });

  const binge = computeBingeMath(show, showState);
  assert.equal(binge?.remainingEpisodes, 8);
  assert.equal(binge?.remainingMinutes, 200);
  assert.equal(binge?.formattedTotal, '3h 20m');
  assert.equal(binge?.daysAtPace(3), 3);

  const journalStates: Record<string, ProfileItemState> = {
    m1: makeState({
      itemId: 'm1',
      title: 'Arrival',
      type: 'movie',
      status: 'completed',
      completedAt: '2026-12-14T21:00:00Z',
      reactionMood: 'Mind-blown',
      notes: 'Amazing sound design\nWatch again soon',
      rating: 9,
    }),
    t1: makeState({
      itemId: 't1',
      title: 'Cowboy Bebop',
      type: 'anime',
      status: 'watching',
      episodeNotes: {
        '1-5': { note: 'Cathedral scene is timeless', updatedAt: '2026-12-14T22:15:00Z' },
      },
    }),
  };
  const decJournal = buildMonthlyJournal(journalStates, 2026, 11);
  assert.equal(decJournal.length, 1);
  assert.equal(decJournal[0].day, 14);
  assert.equal(decJournal[0].entries.length, 2);
  assert.equal(decJournal[0].entries[0].note, 'Amazing sound design');
  assert.equal(decJournal[0].entries[1].episodeLabel, 'S1 E5');
});

test('tvMode: builds curated rows and steps focus deterministically with row memory', () => {
  const states: Record<string, ProfileItemState> = {
    'jikan-10': makeState({
      itemId: 'jikan-10',
      title: 'Cowboy Bebop',
      type: 'anime',
      status: 'watching',
      totalEpisodes: 26,
      watchedEpisodes: { '1-1': true, '1-2': true },
    }),
  };
  const recs = [{ item: sampleCatalog[0], score: 9, reason: 'Match' }];
  const rows = buildTvRows(sampleCatalog, states, recs, 'home');
  assert.equal(rows[0].id, 'upnext');
  assert.equal(rows[0].items[0].totalEpisodes, 26);
  assert.ok(rows.some((r) => r.id === 'movies'));
  assert.ok(rows.some((r) => r.id === 'anime'));

  const lengths = [4, 2, 5];
  let state = { row: 0, col: 0, rowCols: {} };
  state = stepTvFocus(state, 'right', lengths);
  state = stepTvFocus(state, 'right', lengths);
  state = stepTvFocus(state, 'right', lengths);
  assert.equal(state.col, 3);
  state = stepTvFocus(state, 'down', lengths);
  assert.equal(state.row, 1);
  assert.equal(state.col, 1); // clamped to row 1 length 2
  state = stepTvFocus(state, 'up', lengths);
  assert.equal(state.row, 0);
  assert.equal(state.col, 3); // remembered col 3 on row 0
  state = stepTvFocus(state, 'left', lengths);
  assert.equal(state.col, 2);
});

test('tvPlayer: restricts to verified sandbox sources with smart IMDb and fallback selection', () => {
  const sandboxList = getSandboxSources(DEFAULT_SOURCE_SETTINGS);
  assert.deepEqual(
    sandboxList.map((s) => s.id),
    ['vidprime', 'cinesrc', 'vidsrc-pm']
  );

  // Falls back to built-in sandbox list if user disabled all three
  const fallbackList = getSandboxSources({
    ...DEFAULT_SOURCE_SETTINGS,
    disabledSourceIds: ['vidprime', 'cinesrc', 'vidsrc-pm'],
  });
  assert.equal(fallbackList.length, 3);

  // Non-sandbox preferred ID is ignored for TV Mode player
  assert.equal(
    pickBestSandboxSourceId(sampleCatalog[0], DEFAULT_SOURCE_SETTINGS, 'vidlink'),
    'vidprime'
  );
  // Sandbox preferred ID is honored for TMDB titles
  assert.equal(
    pickBestSandboxSourceId(sampleCatalog[0], DEFAULT_SOURCE_SETTINGS, 'cinesrc'),
    'cinesrc'
  );
  // IMDb-only item selects VidSrc PM automatically
  const imdbOnlyItem: MediaItem = {
    ...sampleCatalog[3],
    tmdbId: undefined,
    imdbId: 'tt0903747',
  };
  assert.equal(
    pickBestSandboxSourceId(imdbOnlyItem, DEFAULT_SOURCE_SETTINGS, 'vidprime'),
    'vidsrc-pm'
  );

  assert.equal(getNextSandboxSourceId('vidprime', DEFAULT_SOURCE_SETTINGS), 'cinesrc');
  assert.equal(getNextSandboxSourceId('cinesrc', DEFAULT_SOURCE_SETTINGS), 'vidsrc-pm');
  assert.equal(getNextSandboxSourceId('vidsrc-pm', DEFAULT_SOURCE_SETTINGS), 'vidprime');
});

test('lists: multi-list overlap boost, taste profile signals, and backup preservation', () => {
  const listA: ImportedList = {
    id: 'imp-1',
    name: 'Top Sci-Fi',
    source: 'curated',
    curatedId: 'mind-bending-scifi',
    itemIds: ['tmdb-movie-1', 'tmdb-movie-2'],
    items: [sampleCatalog[0], sampleCatalog[1]],
    importedAt: '2026-12-28T00:00:00Z',
  };
  const listB: ImportedList = {
    id: 'imp-2',
    name: 'Critics Picks',
    source: 'imdb',
    itemIds: ['tmdb-movie-2'],
    items: [sampleCatalog[1]],
    importedAt: '2026-12-28T00:00:00Z',
  };

  const recs = buildRecommendations(sampleCatalog, {}, null, 3, 10, [listA, listB]);
  const overlapPick = recs.find((r) => r.item.id === 'tmdb-movie-2');
  assert.ok(overlapPick);
  assert.match(overlapPick.reason, /In 2 of your lists/i);

  const taste = computeTasteProfile({}, null, [listA, listB]);
  assert.equal(taste.hasSignals, true);
  assert.equal(taste.topGenres[0].genre, 'Sci-Fi');

  const store = createEmptyStore();
  store.importedListsByProfile = { 'prof-haroun': [listA] };
  const parsed = validateAndParseBackup(JSON.stringify(store));
  assert.equal(parsed.store?.importedListsByProfile?.['prof-haroun']?.length, 1);
  assert.equal(parsed.store?.importedListsByProfile?.['prof-haroun']?.[0].name, 'Top Sci-Fi');
});

test('browsing upgrades: story hooks, runtime filters, Top 10 charts, Because You Watched, and vibe shelves', () => {
  assert.equal(makeStoryHook('No synopsis available yet.'), '');
  assert.equal(
    makeStoryHook('A brilliant thief plans one last impossible vault heist in Tokyo. Chaos follows.'),
    'A brilliant thief plans one last impossible vault heist in Tokyo.'
  );
  const longHook = makeStoryHook(
    'An ambitious engineer stranded on a distant icy colony discovers an ancient signal buried beneath the frozen ocean that alters time itself.',
    68
  );
  assert.ok(longHook.length <= 68);
  assert.ok(longHook.endsWith('…'));

  const extraCatalog: MediaItem[] = [
    ...sampleCatalog.map((c) => ({ ...c, posterUrl: `https://example.com/${c.id}.jpg` })),
    {
      id: 'm-short',
      title: 'Tight Heist',
      type: 'movie',
      year: 2025,
      runtimeMin: 84,
      rating: 7.9,
      popularity: 95,
      genres: ['Crime', 'Thriller'],
      overview: 'A master thief leads a crew into an impossible casino vault heist.',
      posterUrl: 'https://example.com/m-short.jpg',
      cast: [],
      directors: [],
      triggerWarnings: [],
      sourceProvider: 'tmdb',
    },
    {
      id: 'm-epic',
      title: 'Starfall Odyssey',
      type: 'movie',
      year: 2026,
      runtimeMin: 152,
      rating: 8.6,
      popularity: 99,
      genres: ['Sci-Fi', 'Adventure'],
      overview: 'A starship crew journeys across a dying galaxy to rescue a lost colony.',
      posterUrl: 'https://example.com/m-epic.jpg',
      cast: [],
      directors: [],
      triggerWarnings: [],
      sourceProvider: 'tmdb',
    },
    {
      id: 'm-mid-1',
      title: 'Neon Caper',
      type: 'movie',
      year: 2024,
      runtimeMin: 102,
      rating: 7.6,
      popularity: 70,
      genres: ['Crime', 'Comedy'],
      overview: 'A clever con artist attempts a high-stakes robbery against a syndicate.',
      posterUrl: 'https://example.com/m-mid-1.jpg',
      cast: [],
      directors: [],
      triggerWarnings: [],
      sourceProvider: 'tmdb',
    },
    {
      id: 'm-mid-2',
      title: 'Shadow Vault',
      type: 'movie',
      year: 2023,
      runtimeMin: 112,
      rating: 7.8,
      popularity: 78,
      genres: ['Crime', 'Action'],
      overview: 'An undercover spy pulls off a midnight heist to expose a mastermind.',
      posterUrl: 'https://example.com/m-mid-2.jpg',
      cast: [],
      directors: [],
      triggerWarnings: [],
      sourceProvider: 'tmdb',
    },
    {
      id: 'm-scifi-2',
      title: 'Lunar Signal',
      type: 'movie',
      year: 2025,
      runtimeMin: 108,
      rating: 8.2,
      popularity: 88,
      genres: ['Sci-Fi', 'Drama'],
      overview: 'Two astronauts on Mars uncover a mysterious alien portal beneath the dust.',
      posterUrl: 'https://example.com/m-scifi-2.jpg',
      cast: [],
      directors: [],
      triggerWarnings: [],
      sourceProvider: 'tmdb',
    },
    {
      id: 'm-scifi-3',
      title: 'Orbital Dream',
      type: 'movie',
      year: 2022,
      runtimeMin: 98,
      rating: 7.7,
      popularity: 64,
      genres: ['Sci-Fi', 'Mystery'],
      overview: 'A lone robot aboard a drifting starship pieces together lost human memories.',
      posterUrl: 'https://example.com/m-scifi-3.jpg',
      cast: [],
      directors: [],
      triggerWarnings: [],
      sourceProvider: 'tmdb',
    },
  ];

  // Runtime filters
  const under90 = filterCatalog(extraCatalog, { ...DEFAULT_DISCOVER_FILTERS, runtimeFilter: 'under90' });
  assert.deepEqual(under90.map((i) => i.id), ['m-short']);
  const over120 = filterCatalog(extraCatalog, { ...DEFAULT_DISCOVER_FILTERS, runtimeFilter: 'over120' });
  assert.ok(over120.some((i) => i.id === 'm-epic'));
  assert.ok(over120.every((i) => i.type === 'movie' && i.runtimeMin > 120));
  const shortEps = filterCatalog(extraCatalog, { ...DEFAULT_DISCOVER_FILTERS, runtimeFilter: 'shortEps' });
  assert.ok(shortEps.some((i) => i.id === 'jikan-10'));
  assert.ok(shortEps.every((i) => i.type !== 'movie' && i.runtimeMin <= 30));

  // Top 10 charts
  const charts = buildTop10Charts(extraCatalog);
  const movieChart = charts.find((c) => c.type === 'movie');
  assert.ok(movieChart);
  assert.equal(movieChart!.items[0].id, 'm-epic');

  // Because You Watched similarity shelves
  const states: Record<string, ProfileItemState> = {
    'tmdb-movie-1': makeState({
      itemId: 'tmdb-movie-1',
      title: 'Arrival',
      type: 'movie',
      status: 'completed',
      loved: true,
      rating: 9,
      genres: ['Sci-Fi', 'Drama'],
      year: 2016,
    }),
  };
  const because = buildBecauseYouWatchedShelves(extraCatalog, states, 2);
  assert.equal(because.length, 1);
  assert.equal(because[0].title, 'Because you watched Arrival');
  assert.equal(because[0].items.some((i) => i.id === 'tmdb-movie-1'), false);
  assert.ok(because[0].items.some((i) => i.id === 'm-scifi-2'));

  // Curated vibe micro-shelves
  const vibes = buildVibeMicroShelves(extraCatalog, 3);
  assert.ok(vibes.some((v) => v.id === 'vibe-heist'));
  assert.ok(vibes.some((v) => v.id === 'vibe-cozy-scifi'));
});

