import { useMemo, useState } from 'react';
import { Check, Download, Play, RotateCcw, Trash2 } from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import { SwipeActionRow } from './SwipeActionRow';
import type { MediaItem, ProfileItemState, WatchPriority, WatchStatus } from '../types';

interface PhoneWatchlistViewProps {
  itemStates: Record<string, ProfileItemState>;
  catalog: MediaItem[];
  onOpenItem: (item: MediaItem) => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onUpdateStatus: (item: MediaItem, status: WatchStatus) => void;
  onRemoveItem: (itemId: string, title: string) => void;
  onClearCompleted: () => void;
  onOpenImportList: () => void;
}

const STATUS_TABS: Array<{ id: WatchStatus; label: string }> = [
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'watching', label: 'Watching' },
  { id: 'completed', label: 'Done' },
  { id: 'dismissed', label: 'Dismissed' },
];

const PRIORITY_RANK: Record<WatchPriority, number> = { high: 0, normal: 1, someday: 2 };

function stateToMediaItem(st: ProfileItemState, catalog: MediaItem[]): MediaItem {
  const hit = catalog.find((c) => c.id === st.itemId);
  if (hit) return hit;
  return {
    id: st.itemId,
    title: st.title,
    type: st.type,
    year: st.year || 2024,
    runtimeMin: st.runtimeMin || 90,
    rating: st.ratingAvg || 0,
    genres: st.genres || [],
    overview: '',
    posterUrl: st.posterUrl,
    cast: [],
    directors: [],
    triggerWarnings: [],
    tmdbId: st.tmdbId,
    imdbId: st.imdbId,
    totalEpisodes: st.totalEpisodes,
    sourceProvider: 'custom',
  };
}

export function PhoneWatchlistView({
  itemStates,
  catalog,
  onOpenItem,
  onPlayItem,
  onUpdateStatus,
  onRemoveItem,
  onClearCompleted,
  onOpenImportList,
}: PhoneWatchlistViewProps) {
  const [statusTab, setStatusTab] = useState<WatchStatus>('watchlist');

  const counts = useMemo(() => {
    const out: Record<WatchStatus, number> = { watchlist: 0, watching: 0, completed: 0, dismissed: 0 };
    for (const s of Object.values(itemStates)) {
      if (out[s.status] !== undefined) out[s.status]++;
    }
    return out;
  }, [itemStates]);

  const rows = useMemo(() => {
    return Object.values(itemStates)
      .filter((s) => s.status === statusTab)
      .sort((a, b) => {
        const pa = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (pa !== 0) return pa;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [itemStates, statusTab]);

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-bold text-white">Watchlist</h1>
        <button
          type="button"
          onClick={onOpenImportList}
          className="min-h-[40px] px-3 rounded-xl bg-[#111827] border border-[#1F2D45] text-xs font-medium text-cyan-300 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Import
        </button>
      </div>

      {/* Status tabs */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#111827] border border-[#1F2D45]">
        {STATUS_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setStatusTab(t.id)}
            className={`min-h-[38px] rounded-lg text-[11px] font-medium flex flex-col items-center justify-center leading-tight cursor-pointer ${
              statusTab === t.id ? 'bg-[#162032] text-cyan-300 font-semibold' : 'text-slate-400'
            }`}
          >
            <span>{t.label}</span>
            <span className="font-mono text-[10px] tabular-nums opacity-80">{counts[t.id]}</span>
          </button>
        ))}
      </div>

      {rows.length > 0 && (
        <div className="flex items-center justify-between text-[11px] text-slate-400 px-0.5">
          <span>
            {statusTab === 'completed' || statusTab === 'dismissed'
              ? 'Swipe right to restore · left to remove'
              : 'Swipe right to mark done · left to remove'}
          </span>
          {statusTab === 'completed' && counts.completed > 0 && (
            <button
              type="button"
              onClick={onClearCompleted}
              className="text-rose-300 font-medium cursor-pointer"
            >
              Clear all
            </button>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="py-12 px-4 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-1.5">
          <p className="text-sm font-medium text-white">Nothing in {statusTab} yet</p>
          <p className="text-xs text-slate-400">Tap any movie or show to save it here.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((st) => {
            const media = stateToMediaItem(st, catalog);
            const isRestore = statusTab === 'completed' || statusTab === 'dismissed';
            return (
              <SwipeActionRow
                key={st.itemId}
                testId={`swipe-row-${st.itemId}`}
                rightLabel={isRestore ? 'Restore' : 'Watched'}
                leftLabel="Remove"
                rightTone={isRestore ? 'cyan' : 'emerald'}
                leftTone="rose"
                rightIcon={isRestore ? <RotateCcw className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                leftIcon={<Trash2 className="w-4 h-4" />}
                onSwipeRight={() => onUpdateStatus(media, isRestore ? 'watchlist' : 'completed')}
                onSwipeLeft={() => onRemoveItem(st.itemId, st.title)}
                className="border border-[#1F2D45]"
              >
                <div className="p-2.5 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenItem(media)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="w-12 shrink-0">
                      <MediaPoster
                        src={media.posterUrl}
                        alt={media.title}
                        type={media.type}
                        aspectClass="aspect-[2/3]"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-sm font-semibold text-white truncate">{media.title}</p>
                      <p className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                        {media.type.toUpperCase()}
                        {media.year > 0 ? ` · ${media.year}` : ''}
                        {st.priority === 'high' ? ' · High' : ''}
                      </p>
                      {media.type !== 'movie' && st.lastEpisode ? (
                        <p className="text-[11px] text-cyan-300 font-mono tabular-nums">
                          S{st.lastSeason || 1} E{st.lastEpisode}
                        </p>
                      ) : null}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPlayItem(media, st.lastSeason || 1, st.lastEpisode || 1)}
                    aria-label={`Play ${media.title}`}
                    className="w-11 h-11 rounded-xl bg-cyan-400 text-slate-950 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  </button>
                </div>
              </SwipeActionRow>
            );
          })}
        </div>
      )}
    </div>
  );
}
