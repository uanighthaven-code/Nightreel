import { Bookmark, Check, Play } from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import { makeStoryHook } from '../utils/recommendations';
import { computeEpisodeProgress } from '../utils/stats';
import type { MediaItem, ProfileItemState } from '../types';

interface MediaCardProps {
  item: MediaItem;
  state?: ProfileItemState;
  reason?: string;
  rank?: number;
  showHook?: boolean;
  onOpen: (item: MediaItem) => void;
  onPlay?: (item: MediaItem, season?: number, episode?: number) => void;
  onToggleSave?: (item: MediaItem) => void;
}

const TYPE_LABEL: Record<MediaItem['type'], string> = {
  movie: 'Movie',
  tv: 'TV',
  anime: 'Anime',
};

export function MediaCard({
  item,
  state,
  reason,
  rank,
  showHook = true,
  onOpen,
  onPlay,
  onToggleSave,
}: MediaCardProps) {
  const metaParts: string[] = [TYPE_LABEL[item.type]];
  if (item.year) metaParts.push(String(item.year));
  if (item.rating > 0) metaParts.push(item.rating.toFixed(1));

  const isSaved = state?.status === 'watchlist' || state?.status === 'watching';
  const isCompleted = state?.status === 'completed';
  const hook = showHook && !reason ? makeStoryHook(item.overview, 88) : '';

  const statusLabel =
    state?.status === 'watching'
      ? 'Watching'
      : isCompleted
      ? 'Watched'
      : state?.status === 'watchlist'
      ? state.priority === 'high'
        ? 'Priority'
        : 'Saved'
      : null;

  const progress =
    item.type !== 'movie' &&
    state &&
    (state.status === 'watching' ||
      state.status === 'completed' ||
      Object.values(state.watchedEpisodes || {}).some(Boolean))
      ? computeEpisodeProgress(state, item)
      : null;

  return (
    <article className="group relative flex flex-col gap-2.5 w-full min-w-0">
      {/* Poster surface with hover quick-actions as sibling buttons (accessible, zero nested buttons) */}
      <div className="relative rounded-xl overflow-hidden bg-[#111827] ring-1 ring-[#1F2D45]/80 group-hover:ring-cyan-400/70 transition-all duration-200">
        <button
          type="button"
          onClick={() => onOpen(item)}
          aria-label={`Open ${item.title}`}
          className="block w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-xl"
        >
          <MediaPoster
            src={item.posterUrl}
            alt={item.title}
            type={item.type}
            imgClassName="group-hover:scale-[1.04]"
          />
        </button>

        {/* Quiet top-left Top 10 rank numeral */}
        {typeof rank === 'number' && rank > 0 && (
          <span
            aria-label={`Rank ${rank}`}
            className="pointer-events-none absolute top-2 left-2 min-w-[28px] h-7 px-1.5 rounded-lg bg-[#070B14]/85 border border-cyan-400/50 text-cyan-300 font-display font-bold text-sm tabular-nums flex items-center justify-center backdrop-blur-sm"
          >
            {rank}
          </span>
        )}

        {/* Quiet top-right watched check mark only when completed */}
        {isCompleted && (
          <span
            aria-label="Watched"
            className="pointer-events-none absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shadow-md"
          >
            <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
          </span>
        )}

        {/* Episode progress bar integrated at base of poster */}
        {progress && progress.total > 0 && progress.watched > 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/50">
            <div
              className={`h-full ${progress.percent >= 100 ? 'bg-emerald-400' : 'bg-cyan-400'}`}
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        )}

        {/* Hover quick-action scrim (desktop pointer + focus-within) */}
        {(onPlay || onToggleSave) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-2.5 pt-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200 flex items-center gap-1.5">
            {onPlay && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPlay(item, state?.lastSeason || 1, state?.lastEpisode || 1);
                }}
                aria-label={`Play ${item.title}`}
                className="pointer-events-auto flex-1 min-h-[34px] px-2.5 rounded-lg bg-white hover:bg-cyan-200 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                {state?.status === 'watching' && item.type !== 'movie' ? 'Resume' : 'Play'}
              </button>
            )}
            {onToggleSave && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSave(item);
                }}
                aria-label={isSaved ? `Remove ${item.title} from watchlist` : `Save ${item.title} to watchlist`}
                aria-pressed={isSaved}
                className={`pointer-events-auto min-h-[34px] w-[34px] shrink-0 rounded-lg flex items-center justify-center cursor-pointer border ${
                  isSaved
                    ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                    : 'bg-black/65 border-white/25 text-white hover:bg-white/20'
                }`}
              >
                {isSaved ? (
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Unboxed clean cinema caption */}
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="text-left min-w-0 space-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:text-cyan-300"
      >
        <div className="font-display text-[15px] font-semibold text-slate-100 group-hover:text-cyan-200 truncate leading-snug">
          {item.title}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-400 tabular-nums truncate">
          <span>{metaParts.join(' · ')}</span>
          {statusLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className={isCompleted ? 'text-emerald-400' : 'text-cyan-300'}>
                {statusLabel}
              </span>
            </>
          )}
        </div>
        {progress && progress.total > 0 && progress.watched > 0 && (
          <p className="text-[11px] font-mono tabular-nums text-slate-500">
            {progress.watched}/{progress.total} eps · {progress.percent}%
          </p>
        )}
        {reason ? (
          <p className="text-xs text-slate-400 line-clamp-2 leading-snug pt-0.5">{reason}</p>
        ) : hook ? (
          <p className="text-[11.5px] text-slate-400/90 line-clamp-2 leading-snug pt-0.5">{hook}</p>
        ) : null}
      </button>
    </article>
  );
}
