import { useMemo, useState } from 'react';
import { Search, Plus, X, Gem, Shuffle, Layers, Check } from 'lucide-react';
import { MediaCard } from './MediaCard';
import { MediaPoster } from './MediaPoster';
import { groupCatalogFranchises } from '../utils/recommendations';
import type { DiscoverFilterState } from '../utils/filters';
import type { EraFilter, MediaItem, MediaType, ProfileItemState } from '../types';

interface DiscoverViewProps {
  items: MediaItem[];
  allGenres: string[];
  filters: DiscoverFilterState;
  itemStates: Record<string, ProfileItemState>;
  loading: boolean;
  searching: boolean;
  tmdbConfigured: boolean;
  onUpdateFilters: (patch: Partial<DiscoverFilterState>) => void;
  onResetFilters: () => void;
  onOpenItem: (item: MediaItem) => void;
  onOpenAddCustom: () => void;
  onOpenTonightPick: () => void;
}

const TYPE_TABS: Array<{ id: MediaType | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV' },
  { id: 'anime', label: 'Anime' },
];

const ERA_TABS: Array<{ id: EraFilter; label: string }> = [
  { id: 'all', label: 'All' },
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
  onUpdateFilters,
  onResetFilters,
  onOpenItem,
  onOpenAddCustom,
  onOpenTonightPick,
}: DiscoverViewProps) {
  const [showFranchises, setShowFranchises] = useState(false);
  const franchiseGroups = useMemo(() => groupCatalogFranchises(items), [items]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-white">Discover</h1>
          <p className="text-sm text-slate-400">
            Live feeds via {tmdbConfigured ? 'TMDB, TVMaze & Jikan' : 'TVMaze & Apple iTunes'} plus your custom room entries.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenTonightPick}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-sm font-medium text-slate-100 flex items-center gap-2 whitespace-nowrap"
          >
            <Shuffle className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            Tonight&apos;s Pick
          </button>
          <button
            type="button"
            onClick={onOpenAddCustom}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add custom
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="space-y-4 bg-[#111827] border border-[#1F2D45] rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              id="discover-search"
              type="search"
              value={filters.searchQuery}
              onChange={(e) => onUpdateFilters({ searchQuery: e.target.value })}
              placeholder="Search titles, genres, cast, directors, studios (press /)"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-100 placeholder:text-slate-500 text-sm focus:border-cyan-400"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#0A0F1A] border border-[#1F2D45] rounded-lg shrink-0">
            {TYPE_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onUpdateFilters({ type: t.id })}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  filters.type === t.id ? 'bg-[#162032] text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-0.5 sm:gap-1 p-1 bg-[#0A0F1A] border border-[#1F2D45] rounded-lg w-full sm:w-auto">
            {ERA_TABS.map((era) => (
              <button
                key={era.id}
                type="button"
                onClick={() => onUpdateFilters({ era: era.id })}
                className={`min-h-[34px] px-1.5 sm:px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 flex-1 sm:flex-initial ${
                  filters.era === era.id ? 'bg-[#162032] text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {era.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by genre"
            value={filters.genre}
            onChange={(e) => onUpdateFilters({ genre: e.target.value })}
            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-200 text-xs"
          >
            <option value="all">All genres</option>
            {allGenres.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>

          <select
            aria-label="Filter by minimum rating"
            value={String(filters.minRating)}
            onChange={(e) => onUpdateFilters({ minRating: Number(e.target.value) })}
            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-200 text-xs"
          >
            <option value="0">Any rating</option>
            <option value="6.5">6.5+</option>
            <option value="7.5">7.5+</option>
            <option value="8">8.0+</option>
            <option value="8.5">8.5+</option>
          </select>

          <select
            aria-label="Sort results"
            value={filters.sortBy}
            onChange={(e) => onUpdateFilters({ sortBy: e.target.value as DiscoverFilterState['sortBy'] })}
            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-200 text-xs"
          >
            <option value="trending">Sort: Featured</option>
            <option value="rating">Sort: Highest rated</option>
            <option value="newest">Sort: Newest</option>
            <option value="runtime">Sort: Shortest</option>
          </select>

          <button
            type="button"
            onClick={() => onUpdateFilters({ hiddenGemsOnly: !filters.hiddenGemsOnly })}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
              filters.hiddenGemsOnly
                ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                : 'bg-[#0A0F1A] border-[#1F2D45] text-slate-300 hover:border-slate-500'
            }`}
          >
            <Gem className="w-3.5 h-3.5" aria-hidden="true" />
            Hidden gems
          </button>

          <button
            type="button"
            onClick={() => setShowFranchises((prev) => !prev)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
              showFranchises
                ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                : 'bg-[#0A0F1A] border-[#1F2D45] text-slate-300 hover:border-slate-500'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            Franchises
          </button>

          {filters.creditQuery && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ creditQuery: '' })}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/50 text-amber-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              Credit: {filters.creditQuery}
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Results Grid or Franchises View */}
      {loading || searching ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="aspect-[2/3] rounded-xl bg-[#111827] border border-[#1F2D45] animate-pulse" />
          ))}
        </div>
      ) : showFranchises ? (
        franchiseGroups.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-2">
            <p className="text-base font-medium text-white">No multi-part franchises in this view yet</p>
            <p className="text-sm text-slate-400">
              Search a saga like &ldquo;Dune&rdquo; or &ldquo;Avatar&rdquo;, or open any movie detail modal to load its full TMDB collection watch order.
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {franchiseGroups.map((group) => {
              const seenCount = group.items.filter((i) => itemStates[i.id]?.status === 'completed').length;
              return (
                <div
                  key={group.key}
                  className="p-4 rounded-2xl bg-[#111827] border border-[#1F2D45] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-white truncate">{group.label}</h2>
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
                          className="w-full flex items-center gap-3 p-2 rounded-xl bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400/70 text-left"
                        >
                          <div className="w-10 shrink-0">
                            <MediaPoster src={part.posterUrl} alt={part.title} type={part.type} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-slate-100 truncate">
                              <span className="font-mono text-xs text-slate-500 mr-1.5">{idx + 1}.</span>
                              {part.title}
                            </p>
                            <p className="text-xs text-slate-400 font-mono tabular-nums">{part.year}</p>
                          </div>
                          {done && <Check className="w-4 h-4 text-emerald-400 shrink-0 mr-1" aria-hidden="true" />}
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
            Try loosening your era or rating filter, or add this title manually as a custom entry.
          </p>
          <div className="flex justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onResetFilters}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#162032] border border-[#1F2D45] text-slate-100 text-sm font-medium"
            >
              Reset filters
            </button>
            <button
              type="button"
              onClick={onOpenAddCustom}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 text-sm font-semibold"
            >
              Add custom entry
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-slate-400 tabular-nums">{items.length} titles</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {items.map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                state={itemStates[item.id]}
                onOpen={onOpenItem}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

