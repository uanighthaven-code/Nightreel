import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  Info,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { makeStoryHook } from '../utils/recommendations';
import { isSafeHttpUrl } from '../utils/sources';
import type { MediaItem, MediaType, ProfileItemState } from '../types';

type DeckFilter = 'all' | MediaType | 'quick';

interface SwipePickDeckProps {
  catalog: MediaItem[];
  itemStates: Record<string, ProfileItemState>;
  hasMoreCatalog?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onClose: () => void;
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onSave: (item: MediaItem) => void;
  onPass: (item: MediaItem) => void;
  onUndoLast?: (item: MediaItem, action: 'save' | 'pass', prevState?: ProfileItemState) => void;
}

const DECK_FILTERS: Array<{ id: DeckFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV' },
  { id: 'anime', label: 'Anime' },
  { id: 'quick', label: 'Quick' },
];

const SWIPE_THRESHOLD = 95;

export function SwipePickDeck({
  catalog,
  itemStates,
  hasMoreCatalog = false,
  loadingMore = false,
  onLoadMore,
  onClose,
  onPlay,
  onOpenDetails,
  onSave,
  onPass,
  onUndoLast,
}: SwipePickDeckProps) {
  const [filter, setFilter] = useState<DeckFilter>('all');
  const [seenIds, setSeenIds] = useState<Set<string>>(() => new Set());
  const [history, setHistory] = useState<
    Array<{ item: MediaItem; action: 'save' | 'pass'; prevState?: ProfileItemState }>
  >([]);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const lockedHorizontalRef = useRef(false);
  const historyRef = useRef(history);
  historyRef.current = history;

  const deck = useMemo(() => {
    return catalog
      .filter((item) => {
        if (seenIds.has(item.id)) return false;
        const st = itemStates[item.id];
        if (
          st?.status === 'completed' ||
          st?.status === 'dismissed' ||
          st?.status === 'watchlist' ||
          st?.status === 'watching'
        ) {
          return false;
        }
        if (filter === 'quick') {
          return item.type === 'movie'
            ? item.runtimeMin > 0 && item.runtimeMin <= 105
            : item.runtimeMin > 0 && item.runtimeMin <= 36;
        }
        if (filter !== 'all' && item.type !== filter) return false;
        return Boolean(item.posterUrl || item.backdropUrl);
      })
      .sort((a, b) => (b.rating || 0) * 1.4 + (b.popularity ?? 50) * 0.05 - ((a.rating || 0) * 1.4 + (a.popularity ?? 50) * 0.05));
  }, [catalog, itemStates, seenIds, filter]);

  const current = deck[0] || null;
  const nextCard = deck[1] || null;

  // Automatically fetch more catalog entries when deck gets thin
  useEffect(() => {
    if (deck.length <= 4 && hasMoreCatalog && !loadingMore && onLoadMore) {
      onLoadMore();
    }
  }, [deck.length, hasMoreCatalog, loadingMore, onLoadMore]);

  const commitAction = useCallback(
    (action: 'save' | 'pass') => {
      if (!current) return;
      setDragX(0);
      setIsDragging(false);
      setSeenIds((prev) => {
        const next = new Set(prev);
        next.add(current.id);
        return next;
      });
      const prevState = itemStates[current.id];
      setHistory((prev) => [...prev.slice(-19), { item: current, action, prevState }]);
      if (action === 'save') {
        onSave(current);
      } else {
        onPass(current);
      }
    },
    [current, itemStates, onSave, onPass]
  );

  const handleUndo = useCallback(() => {
    const prev = historyRef.current;
    if (prev.length === 0) return;
    const last = prev[prev.length - 1];
    setHistory(prev.slice(0, -1));
    setSeenIds((s) => {
      const next = new Set(s);
      next.delete(last.item.id);
      return next;
    });
    onUndoLast?.(last.item, last.action, last.prevState);
  }, [onUndoLast]);

  // Keyboard & TV remote controls
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        commitAction('pass');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        commitAction('save');
      } else if (e.key === 'Enter' && current) {
        if (target?.closest('button, a')) return;
        e.preventDefault();
        onPlay(current);
      } else if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commitAction, current, handleUndo, onClose, onPlay]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    lockedHorizontalRef.current = false;
    setIsDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (startXRef.current === null || startYRef.current === null) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;
    if (!lockedHorizontalRef.current) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        lockedHorizontalRef.current = true;
      } else if (Math.abs(dy) > 12) {
        startXRef.current = null;
        startYRef.current = null;
        setIsDragging(false);
        return;
      }
    }
    if (lockedHorizontalRef.current) {
      setDragX(dx);
    }
  };

  const handlePointerUp = () => {
    if (startXRef.current === null) return;
    const dx = dragX;
    startXRef.current = null;
    startYRef.current = null;
    lockedHorizontalRef.current = false;
    setIsDragging(false);
    if (dx >= SWIPE_THRESHOLD) {
      commitAction('save');
    } else if (dx <= -SWIPE_THRESHOLD) {
      commitAction('pass');
    } else {
      setDragX(0);
    }
  };

  const saveOpacity = Math.max(0, Math.min(1, dragX / SWIPE_THRESHOLD));
  const passOpacity = Math.max(0, Math.min(1, -dragX / SWIPE_THRESHOLD));
  const rotationDeg = Math.max(-14, Math.min(14, dragX / 18));
  const storyHook = current ? makeStoryHook(current.overview, 180) : '';
  const hasTrailer = Boolean(current?.trailerUrl && isSafeHttpUrl(current.trailerUrl));

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050810]/92 backdrop-blur-md flex flex-col items-center justify-between p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Swipe picks for tonight"
    >
      {/* Top Bar */}
      <div className="w-full max-w-md flex items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="font-display text-lg font-bold text-white leading-tight">Tonight&apos;s Deck</h2>
          <p className="text-xs text-slate-400 tabular-nums">
            {deck.length} {deck.length === 1 ? 'pick' : 'picks'} queued · swipe or use arrows
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleUndo}
            aria-label="Undo last swipe"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#111827] border border-[#1F2D45] text-slate-200 disabled:opacity-35 hover:border-cyan-400/70 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close swipe deck"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#111827] border border-[#1F2D45] text-slate-200 hover:border-cyan-400/70 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Filter Row */}
      <div className="w-full max-w-md flex items-center gap-1.5 overflow-x-auto no-scrollbar py-2 shrink-0">
        {DECK_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => {
              setFilter(f.id);
              setDragX(0);
              setIsDragging(false);
            }}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              filter === f.id
                ? 'bg-cyan-400 text-slate-950 font-semibold'
                : 'bg-[#111827] border border-[#1F2D45] text-slate-300 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Swipe Card Stage */}
      <div className="relative w-full max-w-md flex-1 min-h-[430px] max-h-[590px] flex items-center justify-center my-2">
        {nextCard && (
          <div
            aria-hidden="true"
            className="absolute inset-x-3 inset-y-4 rounded-2xl overflow-hidden bg-[#111827] border border-[#1F2D45] opacity-45 scale-[0.95] pointer-events-none"
          >
            {(nextCard.backdropUrl || nextCard.posterUrl) && (
              <img
                src={nextCard.posterUrl || nextCard.backdropUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )}
          </div>
        )}

        {current ? (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              transform: `translate3d(${dragX}px, 0, 0) rotate(${rotationDeg}deg)`,
              transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              touchAction: 'pan-y',
            }}
            className="relative w-full h-full min-h-[430px] rounded-2xl overflow-hidden bg-[#111827] border border-[#2A3B59] shadow-2xl cursor-grab active:cursor-grabbing select-none flex flex-col justify-end"
          >
            <img
              src={current.posterUrl || current.backdropUrl}
              alt={current.title}
              draggable={false}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/70 to-transparent"
            />

            {/* Directional swipe feedback */}
            {saveOpacity > 0.08 && (
              <div
                style={{ opacity: saveOpacity }}
                className="pointer-events-none absolute top-5 left-5 px-3 py-1.5 rounded-lg border-2 border-cyan-300 bg-[#070B14]/80 text-cyan-200 font-display font-bold text-sm tracking-wide -rotate-6"
              >
                SAVE
              </div>
            )}
            {passOpacity > 0.08 && (
              <div
                style={{ opacity: passOpacity }}
                className="pointer-events-none absolute top-5 right-5 px-3 py-1.5 rounded-lg border-2 border-rose-400 bg-[#070B14]/80 text-rose-200 font-display font-bold text-sm tracking-wide rotate-6"
              >
                SKIP
              </div>
            )}

            {/* Story Hook & Metadata Overlay */}
            <div className="relative z-10 p-5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono text-cyan-300 tabular-nums">
                <span>{current.type.toUpperCase()}</span>
                {current.year > 0 && <span>· {current.year}</span>}
                {current.rating > 0 && <span>· {current.rating.toFixed(1)}/10</span>}
                {current.runtimeMin > 0 && <span>· {current.runtimeMin} min</span>}
              </div>

              <h3 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight line-clamp-2">
                {current.title}
              </h3>

              {current.genres.length > 0 && (
                <p className="text-xs text-slate-300">
                  {current.genres.slice(0, 3).join(' · ')}
                </p>
              )}

              {storyHook && (
                <p className="text-sm text-slate-200/95 leading-relaxed line-clamp-3">
                  {storyHook}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenDetails(current)}
                  className="min-h-[38px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer backdrop-blur-sm"
                >
                  <Info className="w-3.5 h-3.5" aria-hidden="true" />
                  Details
                </button>
                {hasTrailer && (
                  <a
                    href={current.trailerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-cyan-200 flex items-center gap-1.5 backdrop-blur-sm"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    Trailer
                  </a>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full p-8 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-3">
            <p className="font-display text-xl font-semibold text-white">You&apos;re through the deck</p>
            <p className="text-sm text-slate-400">
              {hasMoreCatalog
                ? 'Load more titles from the live catalog or switch formats.'
                : 'Reset the deck or switch format filters to browse more picks.'}
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              {hasMoreCatalog && onLoadMore && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="min-h-[44px] px-5 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer disabled:opacity-60"
                >
                  {loadingMore ? 'Loading more…' : 'Load more titles'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSeenIds(new Set())}
                className="min-h-[44px] px-5 rounded-xl bg-[#162032] border border-[#1F2D45] text-slate-100 text-sm font-medium cursor-pointer"
              >
                Reset deck
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Controls */}
      <div className="w-full max-w-md flex items-center justify-center gap-4 pt-2 shrink-0">
        <button
          type="button"
          disabled={!current}
          onClick={() => commitAction('pass')}
          aria-label="Skip title"
          className="min-w-[60px] min-h-[60px] rounded-full bg-[#111827] border border-rose-500/50 text-rose-300 hover:bg-rose-500/15 disabled:opacity-35 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
        >
          <X className="w-6 h-6" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={!current}
          onClick={() => current && onPlay(current)}
          aria-label="Play title now"
          className="min-h-[56px] px-7 rounded-full bg-white hover:bg-cyan-200 text-slate-950 font-bold text-sm disabled:opacity-35 flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed shadow-lg"
        >
          <Play className="w-4 h-4 fill-current" aria-hidden="true" />
          Watch
        </button>

        <button
          type="button"
          disabled={!current}
          onClick={() => commitAction('save')}
          aria-label="Save title to watchlist"
          className="min-w-[60px] min-h-[60px] rounded-full bg-[#111827] border border-cyan-400/60 text-cyan-300 hover:bg-cyan-400/15 disabled:opacity-35 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
        >
          <Bookmark className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
