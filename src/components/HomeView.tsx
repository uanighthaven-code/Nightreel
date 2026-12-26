import { Play, RefreshCw, Shuffle, BarChart3, Clock, BookOpen, Tv } from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import { MediaCard } from './MediaCard';
import { computeEpisodeProgress, formatTimestamp } from '../utils/stats';
import type { WatchStats } from '../utils/stats';
import type { Recommendation } from '../utils/recommendations';
import type { MediaItem, NavTab, Profile, ProfileItemState } from '../types';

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
  onRefreshForYou: () => void;
  onOpenTonightPick: () => void;
  onOpenJournal?: () => void;
  onEnterTvMode?: () => void;
  onNavigate: (tab: NavTab) => void;
}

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
  onRefreshForYou,
  onOpenTonightPick,
  onOpenJournal,
  onEnterTvMode,
  onNavigate,
}: HomeViewProps) {
  const continueItems = Object.values(itemStates)
    .filter((s) => s.status === 'watching')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 6);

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

  const lp = profile.lastPlayed;

  return (
    <div className="space-y-10">
      {/* Quick Resume / Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#1F2D45] bg-[#111827] min-h-[220px] flex items-end">
        <img
          src="/src/assets/images/nightreel_theater_backdrop_1798259662882.jpg"
          alt="Home theater ambiance"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0F1A] via-[#0A0F1A]/75 to-[#0A0F1A]/35" />
        <div className="relative z-10 w-full p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-cyan-300">
              {lp ? 'Quick resume' : `Welcome back, ${profile.name}`}
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-semibold text-white leading-tight">
              {lp ? lp.title : 'What are we watching tonight?'}
            </h1>
            {lp ? (
              <p className="text-sm text-slate-300 font-mono tabular-nums">
                {lp.type !== 'movie' ? `S${lp.season || 1} E${lp.episode || 1}` : 'Movie'}
                {lp.timestampSec && lp.timestampSec > 0 ? ` · Bookmark ${formatTimestamp(lp.timestampSec)}` : ''}
              </p>
            ) : (
              <p className="text-sm text-slate-300 leading-relaxed">
                Pick a live title from Discover, spin Tonight&apos;s Pick for a mood match, or jump straight into your watchlist.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {lp && (
              <button
                type="button"
                onClick={onResumeLastPlayed}
                className="min-h-[46px] px-5 py-2.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center gap-2 whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                Resume last played
              </button>
            )}
            <button
              type="button"
              onClick={onOpenTonightPick}
              className={`min-h-[46px] px-5 py-2.5 rounded-lg font-semibold text-sm flex items-center gap-2 whitespace-nowrap ${
                lp
                  ? 'bg-[#162032] border border-[#1F2D45] text-slate-100 hover:border-cyan-400/70'
                  : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
              }`}
            >
              <Shuffle className="w-4 h-4" aria-hidden="true" />
              Tonight&apos;s Pick
            </button>
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="min-h-[46px] px-4 py-2.5 rounded-lg bg-[#162032] border border-[#1F2D45] text-slate-200 text-sm font-medium hover:border-slate-500 whitespace-nowrap cursor-pointer"
            >
              Browse catalog
            </button>
            {onEnterTvMode && (
              <button
                type="button"
                onClick={onEnterTvMode}
                className="min-h-[46px] px-4 py-2.5 rounded-lg bg-cyan-400/15 border border-cyan-400/60 text-cyan-200 text-sm font-semibold hover:bg-cyan-400 hover:text-slate-950 flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Tv className="w-4 h-4 shrink-0" aria-hidden="true" />
                TV Mode
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Watch Streak & Stats Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4 border-y border-[#1F2D45] py-5">
        <div>
          <p className="text-xs text-slate-400">Watch streak</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-1">
            {stats.currentStreak}{' '}
            <span className="text-xs font-sans font-normal text-slate-400">
              {stats.currentStreak === 1 ? 'day' : 'days'}
            </span>
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Hours watched</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-1">{stats.totalHours}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Completed</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-1">{stats.completedCount}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400">In watchlist</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-1">{stats.watchlistCount}</p>
        </div>
        <div className="col-span-2 lg:col-span-1 flex flex-wrap lg:flex-col lg:items-end justify-start lg:justify-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('recap')}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-sm font-medium text-cyan-300 flex items-center gap-2 whitespace-nowrap"
          >
            <BarChart3 className="w-4 h-4" aria-hidden="true" />
            Year in Review
          </button>
          {onOpenJournal && (
            <button
              type="button"
              onClick={onOpenJournal}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-emerald-400/70 text-xs font-medium text-emerald-300 flex items-center gap-1.5 whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              Watch Journal
            </button>
          )}
        </div>
      </section>

      {/* Up Next Queue */}
      {continueItems.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-xl font-semibold text-white">Up Next</h2>
              <p className="text-xs text-slate-400">Sorted by most recently watched — ready for Magic Remote resume.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('watchlist')}
              className="min-h-[40px] text-sm text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
            >
              View full list
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {continueItems.map((st) => {
              const media = findMedia(st);
              const epKey = `${st.lastSeason || 1}-${st.lastEpisode || 1}`;
              const bookmark = st.episodeNotes?.[epKey]?.timestampSec;
              const progress = computeEpisodeProgress(st, media);
              return (
                <div
                  key={st.itemId}
                  className="flex gap-3.5 p-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/50"
                >
                  <button
                    type="button"
                    onClick={() => onOpenItem(media)}
                    className="w-20 shrink-0"
                    aria-label={`Open ${st.title}`}
                  >
                    <MediaPoster src={st.posterUrl} alt={st.title} type={st.type} />
                  </button>
                  <div className="flex flex-col justify-between min-w-0 flex-1 py-0.5 gap-2">
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenItem(media)}
                        className="font-display text-base font-semibold text-white hover:text-cyan-200 truncate block w-full text-left"
                      >
                        {st.title}
                      </button>
                      <p className="text-xs text-slate-400 font-mono tabular-nums">
                        {st.type !== 'movie' ? `S${st.lastSeason || 1} E${st.lastEpisode || 1}` : 'Movie'}
                        {bookmark ? ` · ${formatTimestamp(bookmark)}` : ''}
                      </p>
                      {progress && progress.total > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                            <span>{progress.watched} / {progress.total} eps</span>
                            <span className="text-cyan-300">{progress.percent}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#0A0F1A] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-cyan-400"
                              style={{ width: `${progress.percent}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onPlayItem(media, st.lastSeason || 1, st.lastEpisode || 1)}
                        className="min-h-[44px] px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs hover:bg-cyan-300 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                        Resume
                      </button>
                      {st.lastSourceId && (
                        <span className="text-xs text-slate-400 flex items-center gap-1 truncate">
                          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {st.lastSourceId}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Smart For You Preview */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="font-display text-xl font-semibold text-white">For You</h2>
            <p className="text-sm text-slate-400">
              Mixes your loved genres and priority picks with fresh titles, skipping watched franchises.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onRefreshForYou}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => onNavigate('foryou')}
              className="text-sm text-cyan-300 hover:text-cyan-200 whitespace-nowrap hidden sm:inline"
            >
              See all
            </button>
          </div>
        </div>

        {loadingCatalog && recommendations.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="aspect-[2/3] rounded-xl bg-[#111827] border border-[#1F2D45] animate-pulse" />
            ))}
          </div>
        ) : recommendations.length === 0 ? (
          <div className="p-8 rounded-xl bg-[#111827] border border-[#1F2D45] text-center space-y-3">
            <p className="text-sm text-slate-300">No catalog entries loaded yet. Add a custom entry or check Discover.</p>
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm"
            >
              Open Discover
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
            {recommendations.slice(0, 5).map((rec) => (
              <MediaCard
                key={rec.item.id}
                item={rec.item}
                state={itemStates[rec.item.id]}
                reason={rec.reason}
                onOpen={onOpenItem}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
