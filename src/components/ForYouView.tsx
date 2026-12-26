import { RefreshCw, ThumbsDown, BookmarkPlus } from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import type { Recommendation } from '../utils/recommendations';
import type { MediaItem, ProfileItemState } from '../types';

interface ForYouViewProps {
  recommendations: Recommendation[];
  itemStates: Record<string, ProfileItemState>;
  onRefresh: () => void;
  onOpenItem: (item: MediaItem) => void;
  onQuickSave: (item: MediaItem) => void;
  onDismiss: (item: MediaItem) => void;
}

export function ForYouView({
  recommendations,
  itemStates,
  onRefresh,
  onOpenItem,
  onQuickSave,
  onDismiss,
}: ForYouViewProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-white">For You</h1>
          <p className="text-sm text-slate-400">
            Learns from watched, loved, and high-priority picks while pushing down dismissed titles and avoiding franchise spam.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="min-h-[42px] px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          Refresh picks
        </button>
      </div>

      {recommendations.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#111827] border border-[#1F2D45] text-center space-y-2">
          <p className="text-base font-medium text-white">No fresh picks ready yet</p>
          <p className="text-sm text-slate-400">Rate or save a few titles in Discover, then hit Refresh picks.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {recommendations.map((rec) => {
            const saved = itemStates[rec.item.id]?.status === 'watchlist' || itemStates[rec.item.id]?.status === 'watching';
            return (
              <div
                key={rec.item.id}
                className="flex gap-4 p-3.5 rounded-xl bg-[#111827] border border-[#1F2D45]"
              >
                <button
                  type="button"
                  onClick={() => onOpenItem(rec.item)}
                  className="w-24 shrink-0"
                  aria-label={`Open ${rec.item.title}`}
                >
                  <MediaPoster src={rec.item.posterUrl} alt={rec.item.title} type={rec.item.type} />
                </button>
                <div className="flex flex-col justify-between min-w-0 flex-1">
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => onOpenItem(rec.item)}
                      className="font-display text-base font-semibold text-white hover:text-cyan-200 line-clamp-1 text-left w-full"
                    >
                      {rec.item.title}
                    </button>
                    <p className="text-xs text-slate-400 tabular-nums">
                      {rec.item.type.toUpperCase()} · {rec.item.year} · {rec.item.rating > 0 ? `${rec.item.rating.toFixed(1)}` : 'Custom'}
                    </p>
                    <p className="text-xs text-cyan-300/90 leading-snug pt-0.5">{rec.reason}</p>
                  </div>

                  <div className="flex items-center gap-2 pt-3">
                    <button
                      type="button"
                      onClick={() => onQuickSave(rec.item)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                        saved
                          ? 'bg-cyan-400/15 border border-cyan-400 text-cyan-200'
                          : 'bg-cyan-400 text-slate-950 font-semibold hover:bg-cyan-300'
                      }`}
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      {saved ? 'Saved' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismiss(rec.item)}
                      aria-label={`Dismiss ${rec.item.title}`}
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-rose-400/60 text-xs text-slate-400 hover:text-rose-300 flex items-center gap-1"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
