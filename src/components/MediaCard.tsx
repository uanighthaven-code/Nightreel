import { MediaPoster } from './MediaPoster';
import { computeEpisodeProgress } from '../utils/stats';
import type { MediaItem, ProfileItemState } from '../types';

interface MediaCardProps {
  item: MediaItem;
  state?: ProfileItemState;
  reason?: string;
  onOpen: (item: MediaItem) => void;
}

export function MediaCard({ item, state, reason, onOpen }: MediaCardProps) {
  const metaParts: string[] = [item.type.toUpperCase()];
  if (item.year) metaParts.push(String(item.year));
  if (item.rating > 0) metaParts.push(`${item.rating.toFixed(1)}`);

  const statusLabel =
    state?.status === 'watching'
      ? 'Watching'
      : state?.status === 'completed'
      ? 'Watched'
      : state?.status === 'watchlist'
      ? state.priority === 'high'
        ? 'Priority'
        : 'Saved'
      : null;

  const progress =
    item.type !== 'movie' && state && (state.status === 'watching' || state.status === 'completed' || Object.values(state.watchedEpisodes || {}).some(Boolean))
      ? computeEpisodeProgress(state, item)
      : null;

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="group text-left w-full flex flex-col gap-2.5 p-2.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 hover:bg-[#162032] focus-visible:border-cyan-400 focus-visible:bg-[#162032]"
    >
      <MediaPoster src={item.posterUrl} alt={item.title} type={item.type} />
      <div className="px-1 pb-1 space-y-1.5 w-full min-w-0">
        <div className="font-display text-[15px] font-semibold text-slate-100 group-hover:text-cyan-200 truncate">
          {item.title}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-400 tabular-nums truncate">
          <span>{metaParts.join(' · ')}</span>
          {statusLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className={state?.status === 'completed' ? 'text-emerald-400' : 'text-cyan-300'}>
                {statusLabel}
              </span>
            </>
          )}
        </div>
        {progress && progress.total > 0 && (
          <div className="space-y-1 pt-0.5">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
              <span>{progress.watched} / {progress.total} eps</span>
              <span className={progress.percent >= 100 ? 'text-emerald-300' : 'text-cyan-300'}>{progress.percent}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#0A0F1A] overflow-hidden">
              <div
                className={`h-full rounded-full ${progress.percent >= 100 ? 'bg-emerald-400' : 'bg-cyan-400'}`}
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}
        {reason && (
          <p className="text-xs text-slate-400 line-clamp-2 leading-snug pt-0.5">{reason}</p>
        )}
      </div>
    </button>
  );
}

