import { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Download,
  Info,
  Play,
  RefreshCw,
  Shuffle,
  ThumbsDown,
} from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import { MOOD_PRESETS, matchesMoodPreset, type MoodPresetId } from '../utils/filters';
import { computeTasteProfile, type Recommendation } from '../utils/recommendations';
import type { ImportedList, MediaItem, MediaType, Profile, ProfileItemState } from '../types';

interface ForYouViewProps {
  profile: Profile;
  recommendations: Recommendation[];
  itemStates: Record<string, ProfileItemState>;
  importedLists?: ImportedList[];
  onRefresh: () => void;
  onOpenItem: (item: MediaItem) => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onQuickSave: (item: MediaItem) => void;
  onDismiss: (item: MediaItem) => void;
  onOpenTonightPick: () => void;
  onOpenImportList?: () => void;
  onBrowseList?: (listId: string) => void;
  onBrowseGenre: (genre: string) => void;
  onToggleFavoriteGenre?: (genre: string) => void;
}

const STARTER_GENRES = [
  'Action',
  'Drama',
  'Sci-Fi',
  'Comedy',
  'Thriller',
  'Animation',
  'Fantasy',
  'Crime',
  'Mystery',
  'Romance',
];

const TYPE_LABEL: Record<MediaType, string> = {
  movie: 'Movie',
  tv: 'TV',
  anime: 'Anime',
};

export function ForYouView({
  profile,
  recommendations,
  itemStates,
  importedLists = [],
  onRefresh,
  onOpenItem,
  onPlayItem,
  onQuickSave,
  onDismiss,
  onOpenTonightPick,
  onOpenImportList,
  onBrowseList,
  onBrowseGenre,
  onToggleFavoriteGenre,
}: ForYouViewProps) {
  const [typeFilter, setTypeFilter] = useState<MediaType | 'all'>('all');
  const [moodFilter, setMoodFilter] = useState<MoodPresetId>('all');
  const [spotlightOffset, setSpotlightOffset] = useState(0);

  const taste = useMemo(
    () => computeTasteProfile(itemStates, profile, importedLists),
    [itemStates, profile, importedLists]
  );

  const filteredRecs = useMemo(() => {
    return recommendations.filter((rec) => {
      if (typeFilter !== 'all' && rec.item.type !== typeFilter) return false;
      if (moodFilter !== 'all' && !matchesMoodPreset(rec.item, moodFilter)) return false;
      return true;
    });
  }, [recommendations, typeFilter, moodFilter]);

  const activeSpotlight =
    filteredRecs.length > 0 ? filteredRecs[spotlightOffset % filteredRecs.length] : null;
  const remainingRecs = useMemo(() => {
    if (!activeSpotlight) return [];
    return filteredRecs.filter((r) => r.item.id !== activeSpotlight.item.id);
  }, [filteredRecs, activeSpotlight]);

  const spotlightSaved = activeSpotlight
    ? itemStates[activeSpotlight.item.id]?.status === 'watchlist' ||
      itemStates[activeSpotlight.item.id]?.status === 'watching'
    : false;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            For {profile.name}
          </h1>
          <p className="text-sm text-slate-400">
            Tailored from your loved titles, ratings, and saves — skipping watched franchises and dismissed picks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenImportList && (
            <button
              type="button"
              onClick={onOpenImportList}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-sm font-medium text-cyan-200 flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              Import list
            </button>
          )}
          <button
            type="button"
            onClick={onOpenTonightPick}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-sm font-medium text-slate-100 flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Shuffle className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            Surprise me
          </button>
          <button
            type="button"
            onClick={() => {
              setSpotlightOffset(0);
              onRefresh();
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Shuffle picks
          </button>
        </div>
      </div>

      {/* Honest Taste Profile Strip (real user data + imported lists) */}
      <section className="py-4 border-y border-[#1F2D45] space-y-3">
        {importedLists.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-[#1F2D45]/70">
            <span className="text-xs font-medium text-cyan-300 mr-1">Imported lists:</span>
            {importedLists.map((list) =>
              onBrowseList ? (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => onBrowseList(list.id)}
                  className="text-xs text-slate-200 hover:text-cyan-200 bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 rounded-lg px-2.5 py-1 tabular-nums cursor-pointer"
                >
                  {list.name} · {list.items.length}
                </button>
              ) : (
                <span
                  key={list.id}
                  className="text-xs text-slate-200 bg-[#111827] border border-[#1F2D45] rounded-lg px-2.5 py-1 tabular-nums"
                >
                  {list.name} · {list.items.length}
                </span>
              )
            )}
            {onOpenImportList && (
              <button
                type="button"
                onClick={onOpenImportList}
                className="text-xs text-cyan-300 hover:text-cyan-200 ml-1 cursor-pointer"
              >
                Manage
              </button>
            )}
          </div>
        )}
        {taste.hasSignals ? (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-400 mr-1">Top genres</span>
              {taste.topGenres.map(({ genre }) => (
                <button
                  key={genre}
                  type="button"
                  onClick={() => onBrowseGenre(genre)}
                  className="min-h-[32px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs font-medium text-slate-100 hover:text-cyan-200 cursor-pointer"
                >
                  {genre}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-400 tabular-nums shrink-0">
              {taste.preferredType && (
                <span>
                  {taste.completedCount > 0 ? 'Most watched:' : 'Top format:'}{' '}
                  <strong className="text-slate-100 font-semibold">
                    {TYPE_LABEL[taste.preferredType]}
                  </strong>
                </span>
              )}
              {taste.avgRated !== null && (
                <span>
                  Avg rating:{' '}
                  <strong className="text-slate-100 font-mono font-semibold">
                    {taste.avgRated}/10
                  </strong>
                </span>
              )}
              <span>
                <strong className="text-slate-100 font-mono font-semibold">
                  {taste.completedCount}
                </strong>{' '}
                watched
              </span>
              <span>
                <strong className="text-slate-100 font-mono font-semibold">
                  {taste.watchlistCount}
                </strong>{' '}
                saved
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-300">
              Tune {profile.name}&apos;s recommendations — tap a few favorite genres to sharpen your picks right away:
            </p>
            <div className="flex flex-wrap gap-2">
              {STARTER_GENRES.map((genre) => {
                const selected = profile.favoriteGenres?.includes(genre);
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() =>
                      onToggleFavoriteGenre ? onToggleFavoriteGenre(genre) : onBrowseGenre(genre)
                    }
                    className={`min-h-[36px] px-3.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      selected
                        ? 'bg-cyan-400 border-cyan-300 text-slate-950 font-semibold'
                        : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:border-cyan-400/70'
                    }`}
                  >
                    {genre}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Filter Picks Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#111827] border border-[#1F2D45] rounded-xl">
          {(['all', 'movie', 'tv', 'anime'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTypeFilter(t);
                setSpotlightOffset(0);
              }}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                typeFilter === t ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t === 'all' ? 'All picks' : t === 'movie' ? 'Movies' : t === 'tv' ? 'TV' : 'Anime'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setMoodFilter('all');
              setSpotlightOffset(0);
            }}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
              moodFilter === 'all'
                ? 'bg-cyan-400/15 border-cyan-400/70 text-cyan-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-slate-500'
            }`}
          >
            Any mood
          </button>
          {MOOD_PRESETS.map((m) => {
            const active = moodFilter === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMoodFilter(active ? 'all' : m.id);
                  setSpotlightOffset(0);
                }}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-cyan-400 border-cyan-300 text-slate-950 font-semibold'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-cyan-400/50 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty State */}
      {filteredRecs.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-3">
          <p className="text-base font-medium text-white">No picks match this filter right now</p>
          <p className="text-sm text-slate-400">
            Clear your mood or type filter, or shuffle for a fresh batch of recommendations.
          </p>
          <div className="flex justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setTypeFilter('all');
                setMoodFilter('all');
              }}
              className="min-h-[40px] px-4 rounded-xl bg-[#162032] border border-[#1F2D45] text-slate-100 text-xs font-semibold cursor-pointer"
            >
              Show all picks
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="min-h-[40px] px-4 rounded-xl bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Shuffle picks
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* #1 Featured Top Match */}
          {activeSpotlight && (
            <section className="relative overflow-hidden rounded-2xl border border-[#1F2D45] bg-[#0D1322] min-h-[280px] sm:min-h-[320px] flex items-end">
              {(activeSpotlight.item.backdropUrl || activeSpotlight.item.posterUrl) && (
                <img
                  src={activeSpotlight.item.backdropUrl || activeSpotlight.item.posterUrl}
                  alt={activeSpotlight.item.title}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover object-top opacity-80"
                />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#070B14]/95 via-[#070B14]/65 to-transparent"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0A0F1A]/95 via-[#0A0F1A]/22 to-transparent"
              />

              <div className="relative z-10 w-full p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div className="space-y-2.5 max-w-2xl">
                  <p className="text-xs font-semibold text-cyan-300">
                    Top match for {profile.name} · {activeSpotlight.reason}
                  </p>
                  <h2 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight">
                    {activeSpotlight.item.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 tabular-nums">
                    {TYPE_LABEL[activeSpotlight.item.type]} · {activeSpotlight.item.year}
                    {activeSpotlight.item.rating > 0
                      ? ` · ${activeSpotlight.item.rating.toFixed(1)}/10`
                      : ''}
                    {activeSpotlight.item.genres.slice(0, 3).length > 0
                      ? ` · ${activeSpotlight.item.genres.slice(0, 3).join(', ')}`
                      : ''}
                  </p>
                  {activeSpotlight.item.overview && (
                    <p className="text-sm text-slate-200/90 line-clamp-2 max-w-xl leading-relaxed">
                      {activeSpotlight.item.overview}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => onPlayItem(activeSpotlight.item, 1, 1)}
                      className="min-h-[44px] px-5 rounded-xl bg-white hover:bg-cyan-200 text-slate-950 font-semibold text-sm flex items-center gap-2 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                      Play now
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenItem(activeSpotlight.item)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#111827]/85 border border-white/15 hover:border-cyan-400/70 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
                    >
                      <Info className="w-4 h-4" aria-hidden="true" />
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickSave(activeSpotlight.item)}
                      className={`min-h-[44px] px-4 rounded-xl border text-sm font-medium flex items-center gap-2 cursor-pointer ${
                        spotlightSaved
                          ? 'bg-cyan-400/20 border-cyan-400 text-cyan-200'
                          : 'bg-black/45 border-white/15 text-slate-100 hover:border-cyan-400'
                      }`}
                    >
                      {spotlightSaved ? (
                        <Check className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Bookmark className="w-4 h-4" aria-hidden="true" />
                      )}
                      {spotlightSaved ? 'Saved' : 'Watchlist'}
                    </button>
                    {filteredRecs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSpotlightOffset((o) => o + 1)}
                        className="min-h-[44px] px-3.5 rounded-xl text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                      >
                        Next match
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Ranked Recommendation Cards */}
          {remainingRecs.length > 0 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {remainingRecs.map((rec) => {
                const st = itemStates[rec.item.id];
                const saved = st?.status === 'watchlist' || st?.status === 'watching';
                return (
                  <article
                    key={rec.item.id}
                    className="flex gap-4 p-3.5 rounded-2xl bg-[#111827]/90 border border-[#1F2D45] hover:border-cyan-400/60 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenItem(rec.item)}
                      className="w-24 shrink-0 cursor-pointer"
                      aria-label={`Open ${rec.item.title}`}
                    >
                      <MediaPoster
                        src={rec.item.posterUrl}
                        alt={rec.item.title}
                        type={rec.item.type}
                      />
                    </button>
                    <div className="flex flex-col justify-between min-w-0 flex-1 gap-2">
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => onOpenItem(rec.item)}
                          className="font-display text-base font-semibold text-white hover:text-cyan-200 line-clamp-1 text-left w-full cursor-pointer"
                        >
                          {rec.item.title}
                        </button>
                        <p className="text-xs text-slate-400 tabular-nums">
                          {TYPE_LABEL[rec.item.type]} · {rec.item.year}
                          {rec.item.rating > 0 ? ` · ${rec.item.rating.toFixed(1)}` : ''}
                        </p>
                        <p className="text-xs text-cyan-300/90 leading-snug line-clamp-2">
                          {rec.reason}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => onPlayItem(rec.item, st?.lastSeason || 1, st?.lastEpisode || 1)}
                          className="min-h-[34px] px-3 rounded-lg bg-white hover:bg-cyan-200 text-slate-950 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                          Play
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickSave(rec.item)}
                          className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 border cursor-pointer ${
                            saved
                              ? 'bg-cyan-400/15 border-cyan-400/70 text-cyan-200'
                              : 'bg-[#0A0F1A] border-[#1F2D45] text-slate-200 hover:border-cyan-400'
                          }`}
                        >
                          {saved ? (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {saved ? 'Saved' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDismiss(rec.item)}
                          aria-label={`Not interested in ${rec.item.title}`}
                          title="Not for me"
                          className="min-h-[34px] px-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 flex items-center cursor-pointer"
                        >
                          <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
