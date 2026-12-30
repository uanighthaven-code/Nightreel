import { Bookmark, Check } from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import { makeStoryHook } from '../utils/recommendations';
import type { MediaItem, ProfileItemState } from '../types';

interface PhonePosterCardProps {
  item: MediaItem;
  state?: ProfileItemState;
  onOpen: (item: MediaItem) => void;
  subtitle?: string;
  rank?: number;
  showHook?: boolean;
}

export function PhonePosterCard({
  item,
  state,
  onOpen,
  subtitle,
  rank,
  showHook = false,
}: PhonePosterCardProps) {
  const isSaved = state?.status === 'watchlist' || state?.status === 'watching';
  const isCompleted = state?.status === 'completed';
  const hook = showHook ? makeStoryHook(item.overview, 68) : '';

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="group relative flex flex-col gap-1.5 text-left w-full min-w-0 cursor-pointer active:scale-[0.97] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-xl"
    >
      <div className="relative w-full overflow-hidden rounded-xl border border-[#1F2D45]/75 bg-[#111827]">
        <MediaPoster
          src={item.posterUrl}
          alt={item.title}
          type={item.type}
          aspectClass="aspect-[2/3]"
        />
        {typeof rank === 'number' && rank > 0 && (
          <span
            aria-label={`Rank ${rank}`}
            className="absolute top-1.5 left-1.5 min-w-[22px] h-6 px-1 rounded-md bg-[#070B14]/85 border border-cyan-400/50 text-cyan-300 font-display font-bold text-xs tabular-nums flex items-center justify-center backdrop-blur-sm"
          >
            {rank}
          </span>
        )}
        {(isCompleted || isSaved) && (
          <span
            aria-label={isCompleted ? 'Watched' : 'In Watchlist'}
            className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-md flex items-center justify-center backdrop-blur-sm ${
              isCompleted
                ? 'bg-emerald-500/90 text-slate-950'
                : 'bg-cyan-400/90 text-slate-950'
            }`}
          >
            {isCompleted ? (
              <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            ) : (
              <Bookmark className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            )}
          </span>
        )}
      </div>
      <div className="min-w-0 px-0.5 space-y-0.5">
        <p className="text-[12px] font-medium text-slate-100 leading-tight truncate">
          {item.title}
        </p>
        <p className="text-[10px] text-slate-400 font-mono tabular-nums truncate">
          {subtitle || (
            <>
              {item.year > 0 ? item.year : item.type.toUpperCase()}
              {item.rating > 0 ? ` · ${item.rating.toFixed(1)}` : ''}
            </>
          )}
        </p>
        {hook && (
          <p className="text-[10px] text-slate-400/90 leading-snug line-clamp-2">
            {hook}
          </p>
        )}
      </div>
    </button>
  );
}
