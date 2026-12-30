import { useMemo, useState } from 'react';
import { Gem, Search, Shuffle, SlidersHorizontal, X, Plus } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { PhonePosterCard } from './PhonePosterCard';
import { MOOD_PRESETS, RUNTIME_FILTERS, type DiscoverFilterState } from '../utils/filters';
import type { EraFilter, MediaItem, MediaType, ProfileItemState } from '../types';

interface PhoneDiscoverViewProps {
  items: MediaItem[];
  allGenres: string[];
  filters: DiscoverFilterState;
  itemStates: Record<string, ProfileItemState>;
  loading: boolean;
  searching: boolean;
  hasMoreCatalog?: boolean;
  loadingMoreCatalog?: boolean;
  onLoadMoreCatalog?: () => void;
  onUpdateFilters: (patch: Partial<DiscoverFilterState>) => void;
  onResetFilters: () => void;
  onOpenItem: (item: MediaItem) => void;
  onOpenAddCustom: () => void;
  onOpenTonightPick: () => void;
  onOpenSwipeDeck: () => void;
}

const TYPE_TABS: Array<{ id: MediaType | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV' },
  { id: 'anime', label: 'Anime' },
];

const ERA_TABS: Array<{ id: EraFilter; label: string }> = [
  { id: 'all', label: 'Any era' },
  { id: 'new', label: 'New' },
  { id: '2010s', label: '2010s' },
  { id: '2000s', label: '2000s' },
  { id: '90s', label: '90s' },
  { id: '80s', label: '80s' },
];

export function PhoneDiscoverView({
  items,
  allGenres,
  filters,
  itemStates,
  loading,
  searching,
  hasMoreCatalog = false,
  loadingMoreCatalog = false,
  onLoadMoreCatalog,
  onUpdateFilters,
  onResetFilters,
  onOpenItem,
  onOpenAddCustom,
  onOpenTonightPick,
  onOpenSwipeDeck,
}: PhoneDiscoverViewProps) {
  const [showFilters, setShowFilters] = useState(false);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.type !== 'all') count++;
    if (filters.genre !== 'all') count++;
    if (filters.mood !== 'all') count++;
    if (filters.runtimeFilter !== 'all') count++;
    if (filters.era !== 'all') count++;
    if (filters.minRating > 0) count++;
    if (filters.hiddenGemsOnly) count++;
    if (filters.creditQuery) count++;
    if (filters.sortBy !== 'trending') count++;
    return count;
  }, [filters]);

  return (
    <div className="space-y-3.5">
      {/* Search input + Filters trigger */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="phone-discover-search"
            type="search"
            value={filters.searchQuery}
            onChange={(e) => onUpdateFilters({ searchQuery: e.target.value })}
            placeholder="Search movies, TV, anime…"
            className="w-full min-h-[46px] pl-10 pr-9 rounded-xl bg-[#111827] border border-[#1F2D45] text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
          {filters.searchQuery && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ searchQuery: '' })}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowFilters(true)}
          aria-label="Open filters"
          className={`min-h-[46px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer ${
            activeFilterCount > 0
              ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
              : 'bg-[#111827] border-[#1F2D45] text-slate-200'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className="font-mono text-[11px] tabular-nums">{activeFilterCount}</span>
          )}
        </button>
      </div>

      {/* Quick type tabs + count */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {TYPE_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onUpdateFilters({ type: t.id })}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                filters.type === t.id
                  ? 'bg-white text-slate-950 font-semibold'
                  : 'bg-[#111827] border border-[#1F2D45] text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenSwipeDeck}
            className="min-h-[38px] px-2.5 rounded-lg bg-cyan-400 text-slate-950 font-bold text-[11px] whitespace-nowrap cursor-pointer"
          >
            Swipe
          </button>
          <button
            type="button"
            onClick={onOpenTonightPick}
            aria-label="Tonight pick randomizer"
            className="w-9 h-9 rounded-lg bg-[#111827] border border-[#1F2D45] text-cyan-300 flex items-center justify-center cursor-pointer"
          >
            <Shuffle className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenAddCustom}
            aria-label="Add custom title"
            className="w-9 h-9 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Status metadata line */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-mono tabular-nums">
          {searching ? 'Searching…' : `${items.length} titles`}
          {filters.mood !== 'all' ? ` · ${MOOD_PRESETS.find((m) => m.id === filters.mood)?.label || filters.mood}` : ''}
          {filters.genre !== 'all' ? ` · ${filters.genre}` : ''}
        </span>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onResetFilters}
            className="text-cyan-300 font-medium cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>

      {/* 3-Column Poster Grid */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-3 gap-2.5">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] rounded-xl bg-[#111827] animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="py-12 px-4 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-2">
          <p className="text-sm font-medium text-white">No titles match those filters</p>
          <button
            type="button"
            onClick={onResetFilters}
            className="min-h-[42px] px-4 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            {items.map((item) => (
              <PhonePosterCard
                key={item.id}
                item={item}
                state={itemStates[item.id]}
                showHook={true}
                onOpen={onOpenItem}
              />
            ))}
          </div>
          {hasMoreCatalog && onLoadMoreCatalog && !filters.searchQuery.trim() && (
            <button
              type="button"
              disabled={loadingMoreCatalog}
              onClick={onLoadMoreCatalog}
              className="w-full min-h-[48px] rounded-xl bg-[#111827] border border-[#2A3B59] text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {loadingMoreCatalog ? 'Loading more titles…' : 'Load more titles'}
            </button>
          )}
        </div>
      )}

      {/* Filter Bottom Sheet */}
      <BottomSheet
        open={showFilters}
        title="Filters"
        subtitle={`${items.length} matching titles`}
        onClose={() => setShowFilters(false)}
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onResetFilters}
              className="min-h-[48px] px-4 rounded-xl bg-[#111827] border border-[#1F2D45] text-sm font-medium text-slate-200 cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setShowFilters(false)}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-cyan-400 text-slate-950 font-bold text-sm cursor-pointer"
            >
              Show {items.length} Results
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Format */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400">Format</span>
            <div className="grid grid-cols-4 gap-1.5">
              {TYPE_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdateFilters({ type: t.id })}
                  className={`min-h-[42px] rounded-xl border text-xs font-medium cursor-pointer ${
                    filters.type === t.id
                      ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200 font-semibold'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mood */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400">Mood</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateFilters({ mood: 'all' })}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                  filters.mood === 'all'
                    ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-300'
                }`}
              >
                Any mood
              </button>
              {MOOD_PRESETS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateFilters({ mood: filters.mood === m.id ? 'all' : m.id })}
                  className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                    filters.mood === m.id
                      ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-300'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Runtime / Episode Length */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400">Length</span>
            <div className="grid grid-cols-3 gap-1.5">
              {RUNTIME_FILTERS.map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() =>
                    onUpdateFilters({
                      runtimeFilter: filters.runtimeFilter === rf.id && rf.id !== 'all' ? 'all' : rf.id,
                    })
                  }
                  className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-medium cursor-pointer ${
                    filters.runtimeFilter === rf.id
                      ? 'bg-emerald-400/20 border-emerald-400 text-emerald-200 font-semibold'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-300'
                  }`}
                >
                  {rf.label}
                </button>
              ))}
            </div>
          </div>

          {/* Era */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400">Era</span>
            <div className="grid grid-cols-3 gap-1.5">
              {ERA_TABS.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onUpdateFilters({ era: e.id })}
                  className={`min-h-[40px] rounded-xl border text-xs font-medium cursor-pointer ${
                    filters.era === e.id
                      ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-300'
                  }`}
                >
                  {e.label}
                </button>
              ))}
            </div>
          </div>

          {/* Genre + Sort */}
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-400">Genre</span>
              <select
                value={filters.genre}
                onChange={(e) => onUpdateFilters({ genre: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
              >
                <option value="all">All genres</option>
                {allGenres.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-400">Sort by</span>
              <select
                value={filters.sortBy}
                onChange={(e) => onUpdateFilters({ sortBy: e.target.value as DiscoverFilterState['sortBy'] })}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
              >
                <option value="trending">Trending</option>
                <option value="rating">Highest rated</option>
                <option value="newest">Newest first</option>
                <option value="runtime">Shortest runtime</option>
              </select>
            </label>
          </div>

          {/* Min Rating */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400">Minimum rating</span>
            <div className="grid grid-cols-4 gap-1.5">
              {[0, 6, 7, 8].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onUpdateFilters({ minRating: r })}
                  className={`min-h-[40px] rounded-xl border text-xs font-mono font-medium cursor-pointer tabular-nums ${
                    filters.minRating === r
                      ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-300'
                  }`}
                >
                  {r === 0 ? 'Any' : `${r}.0+`}
                </button>
              ))}
            </div>
          </div>

          {/* Hidden Gems */}
          <button
            type="button"
            onClick={() => onUpdateFilters({ hiddenGemsOnly: !filters.hiddenGemsOnly })}
            className={`w-full min-h-[48px] px-4 rounded-xl border flex items-center justify-between text-sm font-medium cursor-pointer ${
              filters.hiddenGemsOnly
                ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-200'
            }`}
          >
            <span className="flex items-center gap-2">
              <Gem className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              Hidden gems only
            </span>
            <span className="text-xs font-mono">{filters.hiddenGemsOnly ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
