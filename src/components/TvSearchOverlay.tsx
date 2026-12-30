import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Delete, Loader2, Play, Search, X } from 'lucide-react';
import { searchCatalog } from '../lib/catalog';
import { useRemoteFocusTrap } from '../hooks/useRemoteFocusTrap';
import { playFocusCue } from '../utils/audioCues';
import type { MediaItem, ProfileItemState } from '../types';

type SearchTypeFilter = 'all' | 'movie' | 'tv' | 'anime';

interface TvSearchOverlayProps {
  catalog: MediaItem[];
  itemStates: Record<string, ProfileItemState>;
  audioCuesEnabled?: boolean;
  onClose: () => void;
  onOpenItem: (item: MediaItem) => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
}

const KEY_ROWS: string[][] = [
  ['A', 'B', 'C', 'D', 'E', 'F'],
  ['G', 'H', 'I', 'J', 'K', 'L'],
  ['M', 'N', 'O', 'P', 'Q', 'R'],
  ['S', 'T', 'U', 'V', 'W', 'X'],
  ['Y', 'Z', '0', '1', '2', '3'],
  ['4', '5', '6', '7', '8', '9'],
];

const TYPE_FILTERS: Array<{ id: SearchTypeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV' },
  { id: 'anime', label: 'Anime' },
];

const QUICK_SEARCHES = ['Batman', 'Dune', 'Breaking Bad', 'One Piece', 'Interstellar', 'Spider-Man'];

const RING =
  'focus:outline-none focus:ring-[3px] focus:ring-cyan-400 focus:ring-offset-2 focus:ring-offset-[#070B14]';

export function TvSearchOverlay({
  catalog,
  itemStates,
  audioCuesEnabled = false,
  onClose,
  onOpenItem,
  onPlayItem,
}: TvSearchOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<SearchTypeFilter>('all');
  const [remoteResults, setRemoteResults] = useState<MediaItem[]>([]);
  const [searching, setSearching] = useState(false);

  useRemoteFocusTrap({
    containerRef,
    active: true,
    initialSelector: '[data-tv-primary="true"]',
  });

  // Escape closes search without exiting TV Mode; Ctrl/Cmd+K clears & focuses input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        playFocusCue('back', audioCuesEnabled);
        onClose();
      } else if (
        e.key === 'Backspace' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName || '')
      ) {
        // Backspace outside text fields trims one character like a TV remote delete button
        e.preventDefault();
        e.stopPropagation();
        setQuery((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [onClose, audioCuesEnabled]);

  // Debounced live server search across TMDB / TVMaze / Jikan
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchCatalog(trimmed, typeFilter)
        .then((items) => {
          if (!cancelled) setRemoteResults(items);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, typeFilter]);

  // Instant local catalog filter merged with live server results (deduped by id)
  const results = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const matchesType = (it: MediaItem) => typeFilter === 'all' || it.type === typeFilter;

    if (!trimmed) {
      return catalog.filter(matchesType).slice(0, 20);
    }

    const localMatches = catalog.filter((it) => {
      if (!matchesType(it)) return false;
      const haystack = [
        it.title,
        String(it.year || ''),
        it.genres.join(' '),
        it.cast.slice(0, 5).join(' '),
        it.directors.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(trimmed);
    });

    const seen = new Set<string>();
    const merged: MediaItem[] = [];
    for (const item of [...localMatches, ...remoteResults.filter(matchesType)]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged.slice(0, 30);
  }, [catalog, remoteResults, query, typeFilter]);

  const appendChar = (ch: string) => {
    setQuery((prev) => (prev.length >= 60 ? prev : prev + ch));
    playFocusCue('tick', audioCuesEnabled);
  };

  const handleBackspace = () => {
    setQuery((prev) => prev.slice(0, -1));
    playFocusCue('tick', audioCuesEnabled);
  };

  const handleClear = () => {
    setQuery('');
    playFocusCue('back', audioCuesEnabled);
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Search NightReel"
      className="fixed inset-0 z-40 bg-[#070B14]/98 text-slate-100 flex flex-col px-6 sm:px-10 pt-5 pb-5 overflow-hidden select-none"
    >
      {/* Top Search Header */}
      <div className="shrink-0 flex flex-wrap items-center gap-3 pb-4 border-b border-[#1F2D45]">
        <button
          type="button"
          onClick={() => {
            playFocusCue('back', audioCuesEnabled);
            onClose();
          }}
          aria-label="Close search"
          className={`min-h-[48px] px-4 rounded-xl bg-[#111827] border border-[#24324B] hover:border-cyan-400 text-slate-100 font-semibold text-sm flex items-center gap-2 cursor-pointer shrink-0 ${RING}`}
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back
        </button>

        <div className="relative flex-1 min-w-[240px]">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-cyan-300"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            data-tv-primary="true"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movies, TV shows, anime…"
            aria-label="Search movies, TV shows, and anime"
            className="w-full min-h-[50px] pl-12 pr-12 rounded-xl bg-[#0F172A] border-2 border-[#2A3B59] focus:border-cyan-400 text-white placeholder:text-slate-500 text-lg font-medium focus:outline-none focus:ring-2 focus:ring-cyan-400/35"
          />
          {query && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear search query"
              className={`absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer ${RING}`}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0" role="group" aria-label="Filter by type">
          {TYPE_FILTERS.map((f) => {
            const active = typeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setTypeFilter(f.id);
                  playFocusCue('tick', audioCuesEnabled);
                }}
                className={`min-h-[46px] px-4 rounded-xl text-sm font-semibold border cursor-pointer transition-colors ${RING} ${
                  active
                    ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                    : 'bg-[#111827] border-[#24324B] text-slate-300 hover:text-white hover:border-slate-500'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Two-Column Remote Search Body */}
      <div className="flex-1 min-h-0 pt-5 grid grid-cols-1 lg:grid-cols-[356px_1fr] gap-6 overflow-hidden">
        {/* Left: On-Screen D-Pad Keyboard (Zero-Cursor Friendly) */}
        <section
          aria-label="On-screen remote keyboard"
          className="flex flex-col gap-3 shrink-0 overflow-y-auto pr-1 pb-2"
        >
          <div className="grid grid-cols-6 gap-2">
            {KEY_ROWS.flat().map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => appendChar(key.toLowerCase())}
                className={`min-h-[46px] rounded-xl bg-[#111827] border border-[#24324B] text-white font-display text-base font-bold hover:bg-[#1E293B] focus:bg-cyan-400 focus:text-slate-950 focus:border-white focus:scale-[1.06] transition-transform cursor-pointer ${RING}`}
              >
                {key}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => appendChar(' ')}
              className={`min-h-[46px] rounded-xl bg-[#162032] border border-[#2A3B59] text-slate-100 text-sm font-semibold hover:bg-[#1E293B] focus:bg-cyan-400 focus:text-slate-950 focus:border-white cursor-pointer ${RING}`}
            >
              Space
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Delete last character"
              className={`min-h-[46px] rounded-xl bg-[#162032] border border-[#2A3B59] text-slate-100 text-sm font-semibold hover:bg-[#1E293B] focus:bg-cyan-400 focus:text-slate-950 focus:border-white flex items-center justify-center gap-1.5 cursor-pointer ${RING}`}
            >
              <Delete className="w-4 h-4" aria-hidden="true" />
              Back
            </button>
            <button
              type="button"
              onClick={handleClear}
              className={`min-h-[46px] rounded-xl bg-[#162032] border border-[#2A3B59] text-slate-200 text-sm font-semibold hover:bg-rose-500/20 hover:border-rose-400/50 focus:bg-cyan-400 focus:text-slate-950 focus:border-white cursor-pointer ${RING}`}
            >
              Clear
            </button>
          </div>

          {/* Quick Starters */}
          <div className="pt-2 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Quick picks
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_SEARCHES.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => {
                    setQuery(term);
                    playFocusCue('select', audioCuesEnabled);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-full bg-[#0F172A] border border-[#24324B] text-xs font-medium text-slate-200 hover:border-cyan-400 hover:text-cyan-200 focus:bg-cyan-400 focus:text-slate-950 focus:border-white cursor-pointer ${RING}`}
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Live Poster Results Grid */}
        <section
          aria-label="Search results"
          className="flex flex-col min-h-0 overflow-hidden"
        >
          <div className="shrink-0 flex items-center justify-between gap-3 mb-3">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2.5">
              <span>
                {query.trim() ? `Results for “${query.trim()}”` : 'Popular right now'}
              </span>
              {searching && (
                <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" aria-label="Searching" />
              )}
            </h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {results.length} {results.length === 1 ? 'title' : 'titles'}
            </span>
          </div>

          {results.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#24324B] bg-[#0B1220]/70 p-8 text-center">
              <Search className="w-10 h-10 text-slate-600 mb-3" aria-hidden="true" />
              <p className="font-display text-lg font-semibold text-white">
                {searching ? 'Searching catalog…' : 'No matching titles found'}
              </p>
              <p className="text-sm text-slate-400 mt-1 max-w-sm">
                Try fewer letters, switch the filter to All, or tap one of the quick picks on the left.
              </p>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto pr-2 pb-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                {results.map((item) => {
                  const st = itemStates[item.id];
                  const isCompleted = st?.status === 'completed';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        playFocusCue('select', audioCuesEnabled);
                        onOpenItem(item);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          playFocusCue('select', audioCuesEnabled);
                          onPlayItem(item, st?.lastSeason || 1, st?.lastEpisode || 1);
                        }
                      }}
                      aria-label={`${item.title} (${item.year || item.type})`}
                      className={`group text-left rounded-xl overflow-hidden bg-[#111827] border-2 border-[#1F2D45] hover:border-cyan-400 focus:border-white focus:scale-[1.04] transition-transform flex flex-col w-full cursor-pointer ${RING}`}
                    >
                      <div className="relative aspect-[2/3] w-full shrink-0 bg-[#0D1322] overflow-hidden">
                        {item.posterUrl ? (
                          <img
                            src={item.posterUrl}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center p-3 text-center text-xs text-slate-400 font-display">
                            {item.title}
                          </div>
                        )}
                        {isCompleted && (
                          <span
                            aria-label="Watched"
                            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
                          </span>
                        )}
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-mono uppercase text-cyan-200">
                          {item.type}
                        </span>
                        <span className="absolute inset-0 bg-black/45 opacity-0 group-focus:opacity-100 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <span className="w-11 h-11 rounded-full bg-white text-slate-950 flex items-center justify-center shadow-lg">
                            <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                          </span>
                        </span>
                      </div>
                      <div className="p-2.5 space-y-0.5 shrink-0">
                        <p className="text-xs font-semibold text-white line-clamp-1">{item.title}</p>
                        <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                          {item.year || '—'}
                          {item.rating > 0 ? ` · ${item.rating.toFixed(1)}` : ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Remote Hint Strip */}
      <div className="shrink-0 h-8 pt-2 flex items-center justify-between text-[11px] text-slate-400 border-t border-white/5">
        <span>Arrows / D-pad to navigate · Enter to open details · Space on a poster to play right away · Esc to go back</span>
        <span className="hidden sm:inline text-slate-500">Keyboard typing &amp; voice search supported</span>
      </div>
    </div>
  );
}
