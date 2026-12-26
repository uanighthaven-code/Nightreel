import { MediaPoster } from './MediaPoster';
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

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="group text-left w-full flex flex-col gap-2.5 p-2.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 hover:bg-[#162032] focus-visible:border-cyan-400 focus-visible:bg-[#162032]"
    >
      <MediaPoster src={item.posterUrl} alt={item.title} type={item.type} />
      <div className="px-1 pb-1 space-y-1 w-full min-w-0">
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
        {reason && (
          <p className="text-xs text-slate-400 line-clamp-2 leading-snug pt-0.5">{reason}</p>
        )}
      </div>
    </button>
  );
}
