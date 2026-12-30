import { useMemo, useState } from 'react';
import {
  Check,
  Gem,
  Layers,
  LayoutGrid,
  Plus,
  Rows3,
  Search,
  Shuffle,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { MediaCard } from './MediaCard';
import { MediaPoster } from './MediaPoster';
import { MediaShelf } from './MediaShelf';
import { MOOD_PRESETS, RUNTIME_FILTERS, type DiscoverFilterState } from '../utils/filters';
import {
  buildBrowseShelves,
  buildVibeMicroShelves,
  groupCatalogFranchises,
} from '../utils/recommendations';
import type { EraFilter, MediaItem, MediaType, ProfileItemState } from '../types';

type DiscoverLayout = 'grid' | 'shelves' | 'franchises';

interface DiscoverViewProps {
  items: MediaItem[];
  allGenres: string[];
  filters: DiscoverFilterState;
  itemStates: Record<string, ProfileItemState>;
  loading: boolean;
  searching: boolean;
  tmdbConfigured: boolean;
  hasMoreCatalog?: boolean;
  loadingMoreCatalog?: boolean;
  onLoadMoreCatalog?: () => void;
  onUpdateFilters: (patch: Partial<DiscoverFilterState>) => void;
  onResetFilters: () => void;
  onOpenItem: (item: MediaItem) => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onToggleWatchlist: (item: MediaItem) => void;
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

export function DiscoverView({
  items,
  allGenres,
  filters,
  itemStates,
  loading,
  searching,
  tmdbConfigured,
  hasMoreCatalog = false,
  loadingMoreCatalog = false,
  onLoadMoreCatalog,
  onUpdateFilters,
  onResetFilters,
  onOpenItem,
  onPlayItem,
  onToggleWatchlist,
  onOpenAddCustom,
  onOpenTonightPick,
  onOpenSwipeDeck,
}: DiscoverViewProps) {
  const [layout, setLayout] = useState<DiscoverLayout>('grid');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const franchiseGroups = useMemo(() => groupCatalogFranchises(items), [items]);
  const shelves = useMemo(
    () => [...buildBrowseShelves(items), ...buildVibeMicroShelves(items, 4)],
    [items]
  );

  const activeFilterCount =
    (filters.genre !== 'all' ? 1 : 0) +
    (filters.era !== 'all' ? 1 : 0) +
    (filters.mood !== 'all' ? 1 : 0) +
    (filters.runtimeFilter !== 'all' ? 1 : 0) +
    (filters.minRating > 0 ? 1 : 0) +
    (filters.hiddenGemsOnly ? 1 : 0) +
    (filters.creditQuery.trim() ? 1 : 0) +
    (filters.sortBy !== 'trending' ? 1 : 0);

  const hasActiveFilters = Boolean(
    filters.type !== 'all' ||
      activeFilterCount > 0 ||
      filters.searchQuery.trim()
  );

  const activeMoodLabel =
    filters.mood !== 'all' ? MOOD_PRESETS.find((m) => m.id === filters.mood)?.label : null;

  return (
    <div className="space-y-6">
      {/* Open-Canvas Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Discover
          </h1>
          <p className="text-sm text-slate-400">
            Live catalog from {tmdbConfigured ? 'TMDB, TVMaze & Jikan' : 'TVMaze & Apple iTunes'} — filter by mood, genre, era, or saga.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSwipeDeck}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            Swipe Picks
          </button>
          <button
            type="button"
            onClick={onOpenTonightPick}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-sm font-medium text-slate-100 flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Shuffle className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            Tonight&apos;s Pick
          </button>
          <button
            type="button"
            onClick={onOpenAddCustom}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-slate-100 font-medium text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add custom
          </button>
        </div>
      </div>

      {/* Unified Search + Filter Surface */}
      <div className="space-y-4 pb-5 border-b border-[#1F2D45]">
        {/* Row 1: Search + Type Tabs + View Switcher */}
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="discover-search"
              type="search"
              value={filters.searchQuery}
              onChange={(e) => onUpdateFilters({ searchQuery: e.target.value })}
              placeholder="Search titles, genres, cast… (/)"
              className="w-full min-h-[46px] pl-10 pr-10 py-2 rounded-xl bg-[#111827] border border-[#1F2D45] text-slate-100 placeholder:text-slate-500 text-sm focus:border-cyan-400 focus:outline-none"
            />
            {filters.searchQuery && (
              <button
                type="button"
                onClick={() => onUpdateFilters({ searchQuery: '' })}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-[#111827] border border-[#1F2D45] rounded-xl">
              {TYPE_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdateFilters({ type: t.id })}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    filters.type === t.id
                      ? 'bg-white text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div
              className="flex items-center gap-1 p-1 bg-[#111827] border border-[#1F2D45] rounded-xl"
              role="group"
              aria-label="Browse layout"
            >
              <button
                type="button"
                onClick={() => setLayout('grid')}
                aria-pressed={layout === 'grid'}
                title="Grid view"
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  layout === 'grid'
                    ? 'bg-[#1E293B] text-cyan-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setLayout('shelves')}
                aria-pressed={layout === 'shelves'}
                title="Curated shelves"
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  layout === 'shelves'
                    ? 'bg-[#1E293B] text-cyan-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Rows3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Shelves</span>
              </button>
              <button
                type="button"
                onClick={() => setLayout('franchises')}
                aria-pressed={layout === 'franchises'}
                title="Franchise watch orders"
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  layout === 'franchises'
                    ? 'bg-[#1E293B] text-emerald-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Franchises</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-expanded={mobileFiltersOpen}
              className={`md:hidden min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                mobileFiltersOpen || activeFilterCount > 0
                  ? 'bg-cyan-400/15 border-cyan-400/70 text-cyan-200'
                  : 'bg-[#111827] border-[#1F2D45] text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </button>
          </div>
        </div>

        <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} md:block space-y-4`}>
        {/* Row 2: One-Click Mood Selector */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <span className="text-xs font-medium text-slate-400 shrink-0 pr-1">Mood</span>
          <button
            type="button"
            onClick={() => onUpdateFilters({ mood: 'all' })}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
              filters.mood === 'all'
                ? 'bg-cyan-400/15 border-cyan-400/70 text-cyan-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-slate-500'
            }`}
          >
            Any mood
          </button>
          {MOOD_PRESETS.map((m) => {
            const active = filters.mood === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdateFilters({ mood: active ? 'all' : m.id })}
                title={m.description}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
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

        {/* Row 2b: Runtime & Episode-Length Quick Filters */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <span className="text-xs font-medium text-slate-400 shrink-0 pr-1">Length</span>
          {RUNTIME_FILTERS.map((rf) => {
            const active = filters.runtimeFilter === rf.id;
            return (
              <button
                key={rf.id}
                type="button"
                onClick={() => onUpdateFilters({ runtimeFilter: active && rf.id !== 'all' ? 'all' : rf.id })}
                title={rf.description}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-emerald-400/20 border-emerald-400/80 text-emerald-200 font-semibold'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-emerald-400/50 hover:text-white'
                }`}
              >
                {rf.label}
              </button>
            );
          })}
        </div>

        {/* Row 3: Fast Clickable Genre Bar */}
        {allGenres.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <span className="text-xs font-medium text-slate-400 shrink-0 pr-1">Genre</span>
            <button
              type="button"
              onClick={() => onUpdateFilters({ genre: 'all' })}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
                filters.genre === 'all'
                  ? 'bg-white text-slate-950 border-white font-semibold'
                  : 'bg-transparent border-[#1F2D45] text-slate-300 hover:border-slate-500 hover:text-white'
              }`}
            >
              All
            </button>
            {allGenres.map((g) => {
              const active = filters.genre.toLowerCase() === g.toLowerCase();
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => onUpdateFilters({ genre: active ? 'all' : g })}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-950 border-white font-semibold'
                      : 'bg-transparent border-[#1F2D45] text-slate-300 hover:border-cyan-400/50 hover:text-white'
                  }`}
                >
                  {g}
                </button>
              );
            })}
          </div>
        )}

        {/* Row 4: Era, Rating, Sort & Hidden Gems */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-0.5 p-1 bg-[#111827] border border-[#1F2D45] rounded-lg">
            {ERA_TABS.map((era) => (
              <button
                key={era.id}
                type="button"
                onClick={() => onUpdateFilters({ era: era.id })}
                className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  filters.era === era.id
                    ? 'bg-[#1E293B] text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {era.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by minimum rating"
            value={String(filters.minRating)}
            onChange={(e) => onUpdateFilters({ minRating: Number(e.target.value) })}
            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-200 text-xs cursor-pointer"
          >
            <option value="0">Any rating</option>
            <option value="6.5">6.5+ rated</option>
            <option value="7.5">7.5+ rated</option>
            <option value="8">8.0+ rated</option>
            <option value="8.5">8.5+ rated</option>
          </select>

          <select
            aria-label="Sort results"
            value={filters.sortBy}
            onChange={(e) =>
              onUpdateFilters({ sortBy: e.target.value as DiscoverFilterState['sortBy'] })
            }
            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-200 text-xs cursor-pointer"
          >
            <option value="trending">Sort: Featured</option>
            <option value="rating">Sort: Highest rated</option>
            <option value="newest">Sort: Newest first</option>
            <option value="runtime">Sort: Shortest</option>
          </select>

          <button
            type="button"
            onClick={() => onUpdateFilters({ hiddenGemsOnly: !filters.hiddenGemsOnly })}
            aria-pressed={filters.hiddenGemsOnly}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              filters.hiddenGemsOnly
                ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-slate-500'
            }`}
          >
            <Gem className="w-3.5 h-3.5" aria-hidden="true" />
            Hidden gems
          </button>

          {filters.creditQuery && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ creditQuery: '' })}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/50 text-amber-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              Credit: {filters.creditQuery}
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="ml-auto min-h-[36px] px-3 text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
        </div>
      </div>

      {/* Results Content */}
      {loading || searching ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div key={idx} className="aspect-[2/3] rounded-xl bg-[#111827] animate-pulse" />
          ))}
        </div>
      ) : layout === 'franchises' ? (
        franchiseGroups.length === 0 ? (
          <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-2">
            <p className="text-base font-medium text-white">No multi-part franchises in this view yet</p>
            <p className="text-sm text-slate-400">
              Search a saga like &ldquo;Dune&rdquo;, &ldquo;Batman&rdquo;, or &ldquo;Avatar&rdquo;, or open any movie to load its full collection watch order.
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {franchiseGroups.map((group) => {
              const seenCount = group.items.filter(
                (i) => itemStates[i.id]?.status === 'completed'
              ).length;
              return (
                <div
                  key={group.key}
                  className="p-4 rounded-2xl bg-[#111827] border border-[#1F2D45] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-white truncate">
                      {group.label}
                    </h2>
                    <span className="font-mono text-xs text-emerald-300 tabular-nums shrink-0">
                      {seenCount}/{group.items.length} watched
                    </span>
                  </div>
                  <div className="space-y-2">
                    {group.items.map((part, idx) => {
                      const done = itemStates[part.id]?.status === 'completed';
                      return (
                        <button
                          key={part.id}
                          type="button"
                          onClick={() => onOpenItem(part)}
                          className="w-full flex items-center gap-3 p-2 rounded-xl bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400/70 text-left cursor-pointer"
                        >
                          <div className="w-10 shrink-0">
                            <MediaPoster src={part.posterUrl} alt={part.title} type={part.type} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-slate-100 truncate">
                              <span className="font-mono text-xs text-slate-500 mr-1.5">
                                {idx + 1}.
                              </span>
                              {part.title}
                            </p>
                            <p className="text-xs text-slate-400 font-mono tabular-nums">
                              {part.year}
                              {part.rating > 0 ? ` · ${part.rating.toFixed(1)}` : ''}
                            </p>
                          </div>
                          {done && (
                            <Check className="w-4 h-4 text-emerald-400 shrink-0 mr-1" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : items.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-3">
          <p className="text-base font-medium text-white">No titles match these filters</p>
          <p className="text-sm text-slate-400">
            Try loosening your mood, genre, or rating filter, or add this title as a custom entry.
          </p>
          <div className="flex justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onResetFilters}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#162032] border border-[#1F2D45] text-slate-100 text-sm font-medium cursor-pointer"
            >
              Reset filters
            </button>
            <button
              type="button"
              onClick={onOpenAddCustom}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-400 text-slate-950 text-sm font-semibold cursor-pointer"
            >
              Add custom entry
            </button>
          </div>
        </div>
      ) : layout === 'shelves' && shelves.length > 0 ? (
        <div className="space-y-8">
          <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
            <span>
              {items.length} {items.length === 1 ? 'title' : 'titles'} organized into {shelves.length}{' '}
              {shelves.length === 1 ? 'shelf' : 'shelves'}
              {activeMoodLabel ? ` · ${activeMoodLabel}` : ''}
              {filters.genre !== 'all' ? ` · ${filters.genre}` : ''}
            </span>
          </div>
          <div className="space-y-10">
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
                onSeeAll={() => {
                  if (shelf.seeAllFilter) onUpdateFilters(shelf.seeAllFilter);
                  setLayout('grid');
                }}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
            <span>
              {items.length} {items.length === 1 ? 'title' : 'titles'}
              {activeMoodLabel ? ` · ${activeMoodLabel}` : ''}
              {filters.genre !== 'all' ? ` · ${filters.genre}` : ''}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-7 sm:gap-x-5">
            {items.map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                state={itemStates[item.id]}
                onOpen={onOpenItem}
                onPlay={onPlayItem}
                onToggleSave={onToggleWatchlist}
              />
            ))}
          </div>
          {hasMoreCatalog && onLoadMoreCatalog && !filters.searchQuery.trim() && (
            <div className="flex justify-center pt-6">
              <button
                type="button"
                disabled={loadingMoreCatalog}
                onClick={onLoadMoreCatalog}
                className="min-h-[46px] px-8 rounded-xl bg-[#111827] hover:bg-[#162032] border border-[#2A3B59] hover:border-cyan-400/70 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {loadingMoreCatalog ? 'Loading more titles…' : 'Load more titles'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
