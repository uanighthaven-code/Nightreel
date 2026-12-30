import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Play,
  RefreshCw,
  Shuffle,
} from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import { MediaShelf } from './MediaShelf';
import { MOOD_PRESETS, type DiscoverFilterState, type MoodPresetId } from '../utils/filters';
import {
  buildBecauseYouWatchedShelves,
  buildBrowseShelves,
  buildTop10Charts,
  buildVibeMicroShelves,
  type Recommendation,
} from '../utils/recommendations';
import { computeEpisodeProgress, formatTimestamp } from '../utils/stats';
import type { WatchStats } from '../utils/stats';
import type { MediaItem, MediaType, NavTab, Profile, ProfileItemState } from '../types';

interface HomeViewProps {
  profile: Profile;
  itemStates: Record<string, ProfileItemState>;
  catalog: MediaItem[];
  stats: WatchStats;
  recommendations: Recommendation[];
  loadingCatalog: boolean;
  onOpenItem: (item: MediaItem) => void;
  onResumeLastPlayed: () => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  onRefreshForYou: () => void;
  onOpenTonightPick: () => void;
  onOpenSwipeDeck: () => void;
  onOpenJournal?: () => void;
  onNavigate: (tab: NavTab) => void;
  onBrowseWithFilters: (patch: Partial<DiscoverFilterState>) => void;
  onBrowseMood: (mood: MoodPresetId) => void;
}

const TYPE_LABEL: Record<MediaItem['type'], string> = {
  movie: 'Movie',
  tv: 'TV',
  anime: 'Anime',
};

export function HomeView({
  profile,
  itemStates,
  catalog,
  stats,
  recommendations,
  loadingCatalog,
  onOpenItem,
  onResumeLastPlayed,
  onPlayItem,
  onToggleWatchlist,
  onRefreshForYou,
  onOpenTonightPick,
  onOpenSwipeDeck,
  onOpenJournal,
  onNavigate,
  onBrowseWithFilters,
  onBrowseMood,
}: HomeViewProps) {
  const [heroIdx, setHeroIdx] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [top10Type, setTop10Type] = useState<MediaType>('movie');

  const heroItems = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const candidates = [
      ...recommendations.map((r) => ({ item: r.item, reason: r.reason })),
      ...catalog.map((item) => ({
        item,
        reason: item.rating >= 8 ? `Critically acclaimed · ${item.rating.toFixed(1)}/10` : '',
      })),
    ];

    const seen = new Set<string>();
    const deduped: Array<{ item: MediaItem; reason: string }> = [];
    for (const entry of candidates) {
      const { item } = entry;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const st = itemStates[item.id];
      if (st?.status === 'completed' || st?.status === 'dismissed') continue;
      deduped.push(entry);
    }

    // Tier 1: Released, wide backdrop, well-rated (>= 6.8), real synopsis
    const tier1 = deduped.filter(
      ({ item }) =>
        Boolean(item.backdropUrl) &&
        item.year <= currentYear &&
        item.rating >= 6.8 &&
        (item.overview || '').trim().length >= 35
    );
    // Tier 2: Any released title with backdrop or poster
    const tier2 = deduped.filter(
      ({ item }) => Boolean(item.backdropUrl || item.posterUrl) && item.year <= currentYear
    );
    const pool = tier1.length >= 3 ? tier1 : tier2.length > 0 ? tier2 : deduped;

    // Balance format diversity across the 5 slides (at least 1 Movie, 1 TV, 1 Anime when available)
    const out: Array<{ item: MediaItem; reason: string }> = [];
    const picked = new Set<string>();
    for (const fmt of ['movie', 'tv', 'anime'] as const) {
      const match = pool.find((e) => e.item.type === fmt && !picked.has(e.item.id));
      if (match) {
        out.push(match);
        picked.add(match.item.id);
      }
    }
    for (const entry of pool) {
      if (out.length >= 5) break;
      if (picked.has(entry.item.id)) continue;
      out.push(entry);
      picked.add(entry.item.id);
    }
    return out;
  }, [recommendations, catalog, itemStates]);

  // Keep heroIdx valid when catalog/recommendations refresh
  useEffect(() => {
    if (heroItems.length > 0 && heroIdx >= heroItems.length) {
      setHeroIdx(0);
    }
  }, [heroItems.length, heroIdx]);

  // Gentle auto-advance unless hovering or reduced motion is set
  useEffect(() => {
    if (heroItems.length <= 1 || heroPaused) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    const id = window.setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % heroItems.length);
    }, 9000);
    return () => window.clearInterval(id);
  }, [heroItems.length, heroPaused]);

  const activeHero = heroItems[heroIdx] || null;
  const activeHeroState = activeHero ? itemStates[activeHero.item.id] : undefined;
  const activeHeroSaved =
    activeHeroState?.status === 'watchlist' || activeHeroState?.status === 'watching';

  const continueItems = useMemo(
    () =>
      Object.values(itemStates)
        .filter((s) => s.status === 'watching')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 10),
    [itemStates]
  );

  const findMedia = (state: ProfileItemState): MediaItem => {
    const found = catalog.find((c) => c.id === state.itemId);
    if (found) return found;
    return {
      id: state.itemId,
      title: state.title,
      type: state.type,
      year: state.year || 2024,
      runtimeMin: state.runtimeMin || 45,
      rating: state.ratingAvg || 0,
      genres: state.genres || [],
      overview: '',
      posterUrl: state.posterUrl,
      cast: [],
      directors: [],
      triggerWarnings: [],
      tmdbId: state.tmdbId,
      imdbId: state.imdbId,
      sourceProvider: 'custom',
    };
  };

  const shelves = useMemo(() => buildBrowseShelves(catalog), [catalog]);
  const top10Charts = useMemo(() => buildTop10Charts(catalog), [catalog]);
  const activeTop10 = useMemo(
    () => top10Charts.find((c) => c.type === top10Type) || top10Charts[0] || null,
    [top10Charts, top10Type]
  );
  const becauseShelves = useMemo(
    () => buildBecauseYouWatchedShelves(catalog, itemStates, 2),
    [catalog, itemStates]
  );
  const vibeShelves = useMemo(() => buildVibeMicroShelves(catalog, 4), [catalog]);

  const recItems = useMemo(() => recommendations.slice(0, 14).map((r) => r.item), [recommendations]);
  const recReasons = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of recommendations) map[r.item.id] = r.reason;
    return map;
  }, [recommendations]);

  const lp = profile.lastPlayed;

  return (
    <div className="space-y-10 lg:space-y-12">
      {/* Cinematic Interactive Spotlight Hero Carousel */}
      <section
        onMouseEnter={() => setHeroPaused(true)}
        onMouseLeave={() => setHeroPaused(false)}
        aria-label="Featured spotlight"
        className="relative overflow-hidden rounded-2xl border border-[#1F2D45]/80 bg-[#0D1322] min-h-[360px] sm:min-h-[430px] lg:min-h-[480px] flex items-end"
      >
        {activeHero ? (
          <img
            key={activeHero.item.backdropUrl || activeHero.item.posterUrl}
            src={activeHero.item.backdropUrl || activeHero.item.posterUrl}
            alt={activeHero.item.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-500"
          />
        ) : (
          <img
            src="/src/assets/images/nightreel_theater_backdrop_1798259662882.jpg"
            alt="NightReel theater backdrop"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        )}

        {/* Measured multi-stop scrim: stronger on narrow mobile screens for crisp readability over bright faces */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#070B14]/45 sm:bg-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#070B14]/95 via-[#070B14]/65 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0A0F1A] via-[#0A0F1A]/40 sm:via-[#0A0F1A]/25 to-transparent"
        />

        {/* Hero carousel arrows */}
        {heroItems.length > 1 && (
          <div className="hidden sm:flex items-center gap-2 absolute top-5 right-5 z-20">
            <button
              type="button"
              onClick={() => setHeroIdx((i) => (i - 1 + heroItems.length) % heroItems.length)}
              aria-label="Previous featured title"
              className="w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setHeroIdx((i) => (i + 1) % heroItems.length)}
              aria-label="Next featured title"
              className="w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="relative z-10 w-full p-6 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            {activeHero ? (
              <>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-cyan-200/95 font-medium tabular-nums">
                  <span>{TYPE_LABEL[activeHero.item.type]}</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span>{activeHero.item.year}</span>
                  {activeHero.item.rating > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-mono">{activeHero.item.rating.toFixed(1)}/10</span>
                    </>
                  )}
                  {activeHero.item.runtimeMin > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span>{activeHero.item.runtimeMin} min</span>
                    </>
                  )}
                  {activeHero.item.genres.slice(0, 2).length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="text-slate-200">
                        {activeHero.item.genres.slice(0, 2).join(', ')}
                      </span>
                    </>
                  )}
                </div>

                <h1 className="font-display text-3xl sm:text-5xl lg:text-[54px] font-bold text-white leading-[1.06] tracking-tight line-clamp-2">
                  {activeHero.item.title}
                </h1>

                {activeHero.item.overview && (
                  <p className="text-sm sm:text-[15px] text-slate-200/90 leading-relaxed line-clamp-2 sm:line-clamp-3 max-w-xl">
                    {activeHero.item.overview}
                  </p>
                )}

                {activeHero.reason && (
                  <p className="text-xs text-cyan-300 font-medium pt-0.5">
                    {activeHero.reason}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      onPlayItem(
                        activeHero.item,
                        activeHeroState?.lastSeason || 1,
                        activeHeroState?.lastEpisode || 1
                      )
                    }
                    className="min-h-[46px] px-6 py-2.5 rounded-xl bg-white hover:bg-cyan-200 text-slate-950 font-semibold text-sm flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-lg"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    {activeHeroState?.status === 'watching' && activeHero.item.type !== 'movie'
                      ? `Resume S${activeHeroState.lastSeason || 1} E${activeHeroState.lastEpisode || 1}`
                      : 'Play now'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenItem(activeHero.item)}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#111827]/85 hover:bg-[#1E293B] border border-white/15 text-white font-medium text-sm flex items-center gap-2 whitespace-nowrap backdrop-blur-sm cursor-pointer"
                  >
                    <Info className="w-4 h-4" aria-hidden="true" />
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWatchlist(activeHero.item)}
                    aria-pressed={activeHeroSaved}
                    className={`min-h-[46px] px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center gap-2 whitespace-nowrap backdrop-blur-sm cursor-pointer ${
                      activeHeroSaved
                        ? 'bg-cyan-400/20 border-cyan-400/70 text-cyan-200'
                        : 'bg-black/45 border-white/15 text-slate-100 hover:border-cyan-400/70'
                    }`}
                  >
                    {activeHeroSaved ? (
                      <Check className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Bookmark className="w-4 h-4" aria-hidden="true" />
                    )}
                    {activeHeroSaved ? 'Saved' : 'Watchlist'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs font-medium text-cyan-300">Welcome back, {profile.name}</p>
                <h1 className="font-display text-3xl sm:text-5xl font-bold text-white leading-tight">
                  What are we watching tonight?
                </h1>
                <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
                  Explore trending movies, binge-worthy series, and standout anime — tailored to {profile.name}&apos;s profile.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onOpenTonightPick}
                    className="min-h-[46px] px-6 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center gap-2 cursor-pointer"
                  >
                    <Shuffle className="w-4 h-4" aria-hidden="true" />
                    Tonight&apos;s Pick
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('discover')}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#162032] border border-[#1F2D45] text-slate-100 text-sm font-medium hover:border-cyan-400 cursor-pointer"
                  >
                    Browse catalog
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Slide selector dots */}
          {heroItems.length > 1 && (
            <div className="flex items-center gap-2 shrink-0" role="tablist" aria-label="Featured slides">
              {heroItems.map((entry, idx) => {
                const selected = idx === heroIdx;
                return (
                  <button
                    key={entry.item.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-label={`Feature ${entry.item.title}`}
                    onClick={() => setHeroIdx(idx)}
                    className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                      selected ? 'w-8 bg-cyan-400' : 'w-2 bg-white/35 hover:bg-white/60'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Quiet Quick Resume & Taste Summary Bar (hairline dividers, zero heavy boxes) */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 py-4 border-y border-[#1F2D45]/80">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-x-8 gap-y-3">
          {lp && (
            <button
              type="button"
              onClick={onResumeLastPlayed}
              className="col-span-2 group flex items-center gap-3 text-left sm:pr-6 lg:border-r lg:border-[#1F2D45] cursor-pointer"
            >
              <span className="w-9 h-9 rounded-full bg-cyan-400/15 group-hover:bg-cyan-400 text-cyan-300 group-hover:text-slate-950 flex items-center justify-center shrink-0 transition-colors">
                <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400">Continue watching</p>
                <p className="text-sm font-semibold text-white group-hover:text-cyan-200 truncate max-w-[240px]">
                  {lp.title}
                  {lp.type !== 'movie' ? ` · S${lp.season || 1} E${lp.episode || 1}` : ''}
                </p>
              </div>
            </button>
          )}
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="font-mono text-lg font-semibold text-white">{stats.currentStreak}</span>
            <span className="text-xs text-slate-400">day streak</span>
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="font-mono text-lg font-semibold text-white">{stats.totalHours}</span>
            <span className="text-xs text-slate-400">hours watched</span>
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="font-mono text-lg font-semibold text-white">{stats.completedCount}</span>
            <span className="text-xs text-slate-400">completed</span>
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="font-mono text-lg font-semibold text-white">{stats.watchlistCount}</span>
            <span className="text-xs text-slate-400">saved</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSwipeDeck}
            className="min-h-[38px] px-3.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-xs font-semibold text-slate-950 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            Swipe Picks
          </button>
          <button
            type="button"
            onClick={onOpenTonightPick}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-medium text-slate-100 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            Tonight&apos;s Pick
          </button>
          <button
            type="button"
            onClick={() => onNavigate('recap')}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            Year in Review
          </button>
          {onOpenJournal && (
            <button
              type="button"
              onClick={onOpenJournal}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-emerald-400/70 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Journal
            </button>
          )}
        </div>
      </section>

      {/* Up Next Continue Queue */}
      {continueItems.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-white">Up next</h2>
              <p className="text-xs sm:text-sm text-slate-400">Pick up right where you paused</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('watchlist')}
              className="min-h-[38px] text-sm font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap cursor-pointer"
            >
              View watchlist
            </button>
          </div>
          <div className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar">
            {continueItems.map((st) => {
              const media = findMedia(st);
              const epKey = `${st.lastSeason || 1}-${st.lastEpisode || 1}`;
              const bookmark = st.episodeNotes?.[epKey]?.timestampSec;
              const progress = computeEpisodeProgress(st, media);
              return (
                <div
                  key={st.itemId}
                  className="w-[300px] sm:w-[328px] shrink-0 snap-start flex gap-3.5 p-3 rounded-xl bg-[#111827]/90 border border-[#1F2D45] hover:border-cyan-400/60 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenItem(media)}
                    className="w-16 shrink-0 cursor-pointer"
                    aria-label={`Open ${st.title}`}
                  >
                    <MediaPoster src={st.posterUrl} alt={st.title} type={st.type} />
                  </button>
                  <div className="flex flex-col justify-between min-w-0 flex-1 gap-2">
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => onOpenItem(media)}
                        className="font-display text-sm font-semibold text-white hover:text-cyan-200 truncate block w-full text-left cursor-pointer"
                      >
                        {st.title}
                      </button>
                      <p className="text-xs text-slate-400 font-mono tabular-nums truncate">
                        {st.type !== 'movie' ? `S${st.lastSeason || 1} E${st.lastEpisode || 1}` : 'Movie'}
                        {bookmark ? ` · ${formatTimestamp(bookmark)}` : ''}
                      </p>
                      {progress && progress.total > 0 && (
                        <div className="space-y-1 pt-0.5">
                          <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
                            <span>{progress.watched}/{progress.total} eps</span>
                            <span className="text-cyan-300">{progress.percent}%</span>
                          </div>
                          <div className="h-1 rounded-full bg-[#0A0F1A] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-cyan-400"
                              style={{ width: `${progress.percent}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onPlayItem(media, st.lastSeason || 1, st.lastEpisode || 1)}
                      className="self-start min-h-[34px] px-3.5 rounded-lg bg-white hover:bg-cyan-200 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      Resume
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Mood Quick-Browse Bar */}
      <section className="space-y-3" aria-label="Browse by mood">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-lg font-semibold text-white">Browse by mood</h2>
          <button
            type="button"
            onClick={() => onNavigate('discover')}
            className="text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap cursor-pointer"
          >
            All filters
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {MOOD_PRESETS.map((mood) => (
            <button
              key={mood.id}
              type="button"
              onClick={() => onBrowseMood(mood.id)}
              className="text-left p-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 hover:bg-[#162032] transition-colors cursor-pointer space-y-0.5"
            >
              <span className="block text-sm font-semibold text-white truncate">{mood.label}</span>
              <span className="block text-xs text-slate-400 line-clamp-1">{mood.description}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Personalized For You Shelf */}
      {loadingCatalog && recItems.length === 0 ? (
        <section className="space-y-4">
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-white">Picked for you</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4 sm:gap-5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="aspect-[2/3] rounded-xl bg-[#111827] animate-pulse" />
            ))}
          </div>
        </section>
      ) : (
        <MediaShelf
          title={`Picked for ${profile.name}`}
          subtitle="Learns from your ratings, saves, and watch history while skipping watched franchises"
          items={recItems}
          reasonsById={recReasons}
          itemStates={itemStates}
          onOpenItem={onOpenItem}
          onPlayItem={onPlayItem}
          onToggleSave={onToggleWatchlist}
          onSeeAll={() => onNavigate('foryou')}
          headerAction={
            <button
              type="button"
              onClick={onRefreshForYou}
              className="min-h-[36px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Shuffle
            </button>
          }
        />
      )}

      {/* Top 10 Trending Charts by Format */}
      {activeTop10 && (
        <MediaShelf
          title={`Top 10 ${activeTop10.label}`}
          subtitle="Ranked by popularity, rating, and recent release momentum"
          items={activeTop10.items}
          ranked={true}
          itemStates={itemStates}
          onOpenItem={onOpenItem}
          onPlayItem={onPlayItem}
          onToggleSave={onToggleWatchlist}
          onSeeAll={() => onBrowseWithFilters({ type: activeTop10.type, sortBy: 'trending' })}
          headerAction={
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#111827] border border-[#1F2D45]">
              {top10Charts.map((chart) => (
                <button
                  key={chart.type}
                  type="button"
                  onClick={() => setTop10Type(chart.type)}
                  className={`min-h-[30px] px-2.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                    activeTop10.type === chart.type
                      ? 'bg-cyan-400 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {chart.type === 'movie' ? 'Movies' : chart.type === 'tv' ? 'TV' : 'Anime'}
                </button>
              ))}
            </div>
          }
        />
      )}

      {/* Because You Watched Similarity Rows */}
      {becauseShelves.map((shelf) => (
        <MediaShelf
          key={shelf.id}
          title={shelf.title}
          subtitle={shelf.subtitle}
          items={shelf.items}
          itemStates={itemStates}
          onOpenItem={onOpenItem}
          onPlayItem={onPlayItem}
          onToggleSave={onToggleWatchlist}
        />
      ))}

      {/* Curated Vibe Micro-Shelves */}
      {vibeShelves.map((shelf) => (
        <MediaShelf
          key={shelf.id}
          title={shelf.title}
          subtitle={shelf.subtitle}
          items={shelf.items}
          itemStates={itemStates}
          onOpenItem={onOpenItem}
          onPlayItem={onPlayItem}
          onToggleSave={onToggleWatchlist}
        />
      ))}

      {/* Curated Discovery Shelves */}
      {shelves.map((shelf) => (
        <MediaShelf
          key={shelf.id}
          title={shelf.title}
          subtitle={shelf.subtitle}
          items={shelf.items}
          itemStates={itemStates}
          onOpenItem={onOpenItem}
          onPlayItem={onPlayItem}
          onToggleSave={onToggleWatchlist}
          onSeeAll={
            shelf.seeAllFilter
              ? () => onBrowseWithFilters(shelf.seeAllFilter!)
              : () => onNavigate('discover')
          }
        />
      ))}
    </div>
  );
}
