import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  Heart,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { MediaPoster } from './MediaPoster';
import { SwipeActionRow } from './SwipeActionRow';
import type { MediaItem, Profile, ProfileItemState, WatchPriority, WatchStatus } from '../types';

const MOOD_OPTIONS = ['Loved it', 'Mind-blown', 'Cozy', 'Thrilled', 'Moved', 'Meh'];

interface PhoneTitleDetailSheetProps {
  item: MediaItem;
  detailsLoading: boolean;
  state?: ProfileItemState;
  otherProfiles: Profile[];
  onClose: () => void;
  onPlay: (item: MediaItem, season?: number, episode?: number) => void;
  onUpsertState: (item: MediaItem, patch: Partial<ProfileItemState>) => void;
  onRemoveState: (itemId: string, title: string) => void;
  onFilterByCredit: (credit: string) => void;
  onCopyToProfile: (targetProfileId: string, item: MediaItem) => void;
}

export function PhoneTitleDetailSheet({
  item,
  detailsLoading,
  state,
  otherProfiles,
  onClose,
  onPlay,
  onUpsertState,
  onRemoveState,
  onFilterByCredit,
  onCopyToProfile,
}: PhoneTitleDetailSheetProps) {
  const [selectedSeason, setSelectedSeason] = useState(state?.lastSeason || 1);
  const [expandOverview, setExpandOverview] = useState(false);
  const [copyTargetId, setCopyTargetId] = useState(otherProfiles[0]?.id || '');

  useEffect(() => {
    setExpandOverview(false);
    setSelectedSeason(state?.lastSeason || 1);
  }, [item.id, state?.lastSeason]);

  useEffect(() => {
    if (otherProfiles.length > 0 && !otherProfiles.some((p) => p.id === copyTargetId)) {
      setCopyTargetId(otherProfiles[0].id);
    }
  }, [otherProfiles, copyTargetId]);

  const safeTrailerUrl = useMemo(() => {
    if (!item.trailerUrl) return undefined;
    try {
      const parsed = new URL(item.trailerUrl);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : undefined;
    } catch {
      return undefined;
    }
  }, [item.trailerUrl]);

  const status: WatchStatus | undefined = state?.status;
  const isSaved = status === 'watchlist' || status === 'watching';
  const priority: WatchPriority = state?.priority || 'normal';
  const episodes = item.episodes || [];
  const seasons = Array.from(new Set(episodes.map((e) => e.season))).sort((a, b) => a - b);
  const activeSeason = seasons.includes(selectedSeason) ? selectedSeason : seasons[0] || 1;
  const seasonEpisodes = episodes.filter((e) => e.season === activeSeason);
  const watchedMap = state?.watchedEpisodes || {};

  const handleToggleSave = () => {
    onUpsertState(item, {
      status: isSaved ? 'dismissed' : 'watchlist',
      priority: state?.priority || 'normal',
    });
  };

  return (
    <BottomSheet
      open={true}
      onClose={onClose}
      hideHeader={true}
      ariaLabel={`${item.title} details`}
      maxHeightClass="max-h-[92dvh]"
      footer={
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onPlay(item, state?.lastSeason || 1, state?.lastEpisode || 1)}
            className="flex-1 min-h-[48px] px-5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            {state?.status === 'watching' && item.type !== 'movie'
              ? `Play S${state.lastSeason || 1} E${state.lastEpisode || 1}`
              : 'Play Now'}
          </button>
          <button
            type="button"
            onClick={handleToggleSave}
            aria-label={isSaved ? 'Remove from Watchlist' : 'Save to Watchlist'}
            className={`min-h-[48px] px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
              isSaved
                ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-100'
            }`}
          >
            {isSaved ? <Check className="w-4 h-4" aria-hidden="true" /> : <Bookmark className="w-4 h-4" aria-hidden="true" />}
            <span>{isSaved ? 'Saved' : 'Save'}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Swipeable Header Card (Right = Save, Left = Dismiss) */}
        <SwipeActionRow
          rightLabel={isSaved ? 'Watched' : 'Save'}
          leftLabel="Dismiss"
          rightTone={isSaved ? 'emerald' : 'cyan'}
          leftTone="amber"
          rightIcon={isSaved ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          onSwipeRight={() => {
            onUpsertState(item, {
              status: isSaved ? 'completed' : 'watchlist',
              ...(isSaved ? { completedAt: new Date().toISOString() } : {}),
            });
          }}
          onSwipeLeft={() => {
            onUpsertState(item, { status: 'dismissed' });
            onClose();
          }}
          className="border border-[#1F2D45]/90"
        >
          <div className="p-3 flex items-start gap-3.5 relative">
            <div className="w-[82px] shrink-0">
              <MediaPoster
                src={item.posterUrl}
                alt={item.title}
                type={item.type}
                aspectClass="aspect-[2/3]"
              />
            </div>
            <div className="min-w-0 flex-1 pr-9 space-y-1">
              <p className="text-[11px] font-mono text-cyan-300 tabular-nums">
                {item.type.toUpperCase()}
                {item.year > 0 ? ` · ${item.year}` : ''}
                {item.runtimeMin > 0 ? ` · ${item.runtimeMin}m` : ''}
                {item.rating > 0 ? ` · ${item.rating.toFixed(1)}` : ''}
              </p>
              <h2 className="font-display text-xl font-bold text-white leading-tight">
                {item.title}
              </h2>
              {item.genres.length > 0 && (
                <p className="text-xs text-slate-400 line-clamp-2">{item.genres.join(' · ')}</p>
              )}
              <p className="text-[10px] text-slate-500 pt-0.5">
                Swipe card right to {isSaved ? 'mark watched' : 'save'} · left to dismiss
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close title details"
              className="absolute top-2.5 right-2.5 w-9 h-9 rounded-lg bg-[#0A0F1A]/90 border border-[#1F2D45] text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </SwipeActionRow>

        {/* Quick Status Row */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() =>
              onUpsertState(item, {
                status: 'completed',
                completedAt: new Date().toISOString(),
              })
            }
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
              status === 'completed'
                ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-200'
            }`}
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            Watched
          </button>
          <button
            type="button"
            onClick={() => onUpsertState(item, { loved: !state?.loved, status: status || 'completed' })}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
              state?.loved
                ? 'bg-rose-500/15 border-rose-400 text-rose-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-200'
            }`}
          >
            <Heart className={`w-4 h-4 ${state?.loved ? 'fill-current' : ''}`} aria-hidden="true" />
            Love
          </button>
          {safeTrailerUrl ? (
            <a
              href={safeTrailerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3 rounded-xl border bg-[#111827] border-[#1F2D45] text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              Trailer
            </a>
          ) : (
            <button
              type="button"
              disabled={!state}
              onClick={() => {
                if (!state) return;
                onRemoveState(item.id, item.title);
                onClose();
              }}
              className="min-h-[44px] px-3 rounded-xl border bg-[#111827] border-[#1F2D45] text-xs font-semibold text-rose-300 disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Remove
            </button>
          )}
        </div>
        {safeTrailerUrl && state && (
          <button
            type="button"
            onClick={() => {
              onRemoveState(item.id, item.title);
              onClose();
            }}
            className="w-full min-h-[42px] px-3 rounded-xl border bg-[#111827] border-[#1F2D45] text-xs font-semibold text-rose-300 hover:border-rose-400/60 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Remove from list
          </button>
        )}

        {/* Overview */}
        {item.overview && (
          <div className="space-y-1">
            <p className={`text-sm text-slate-300 leading-relaxed ${expandOverview ? '' : 'line-clamp-4'}`}>
              {item.overview}
            </p>
            {item.overview.length > 180 && (
              <button
                type="button"
                onClick={() => setExpandOverview((v) => !v)}
                className="text-xs font-medium text-cyan-300 cursor-pointer"
              >
                {expandOverview ? 'Show less' : 'Read more'}
              </button>
            )}
          </div>
        )}

        {/* Priority & Rating */}
        <div className="grid grid-cols-2 gap-3 border-t border-[#1F2D45] pt-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-400">Priority</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#111827] border border-[#1F2D45]">
              {(['high', 'normal', 'someday'] as WatchPriority[]).map((pr) => (
                <button
                  key={pr}
                  type="button"
                  onClick={() => onUpsertState(item, { priority: pr, status: status || 'watchlist' })}
                  className={`min-h-[34px] rounded-lg text-[11px] font-medium capitalize cursor-pointer ${
                    priority === pr ? 'bg-[#162032] text-cyan-300' : 'text-slate-400'
                  }`}
                >
                  {pr === 'someday' ? 'Later' : pr}
                </button>
              ))}
            </div>
          </div>
          <label className="space-y-1.5 block">
            <span className="block text-xs font-medium text-slate-400">Your rating</span>
            <select
              value={state?.rating ? String(state.rating) : ''}
              onChange={(e) =>
                onUpsertState(item, {
                  rating: e.target.value ? Number(e.target.value) : undefined,
                  status: status || 'completed',
                })
              }
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
            >
              <option value="">Not rated</option>
              {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={String(n)}>{n} / 10</option>
              ))}
            </select>
          </label>
        </div>

        {/* Mood Check-in */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-slate-400">Mood check-in</span>
          <div className="flex flex-wrap gap-1.5">
            {MOOD_OPTIONS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onUpsertState(item, { reactionMood: m, status: status || 'completed' })}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                  state?.reactionMood === m
                    ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-300'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Cast / Director quick credits */}
        {(item.directors.length > 0 || item.cast.length > 0 || detailsLoading) && (
          <div className="space-y-1.5 text-xs border-t border-[#1F2D45] pt-4">
            {item.directors.length > 0 && (
              <p className="text-slate-400">
                Director:{' '}
                {item.directors.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      onFilterByCredit(d);
                      onClose();
                    }}
                    className="text-cyan-300 font-medium cursor-pointer"
                  >
                    {d}
                    {i < item.directors.length - 1 ? ', ' : ''}
                  </button>
                ))}
              </p>
            )}
            {item.cast.length > 0 && (
              <p className="text-slate-400">
                Cast:{' '}
                {item.cast.slice(0, 6).map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      onFilterByCredit(c);
                      onClose();
                    }}
                    className="text-slate-200 cursor-pointer"
                  >
                    {c}
                    {i < Math.min(item.cast.length, 6) - 1 ? ', ' : ''}
                  </button>
                ))}
              </p>
            )}
            {detailsLoading && <p className="text-slate-500">Loading cast &amp; episodes…</p>}
          </div>
        )}

        {/* Episodes list (compact thumb rows) */}
        {item.type !== 'movie' && episodes.length > 0 && (
          <div className="space-y-2.5 border-t border-[#1F2D45] pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-white">Episodes</h3>
              {seasons.length > 1 && (
                <select
                  aria-label="Select season"
                  value={String(activeSeason)}
                  onChange={(e) => setSelectedSeason(Number(e.target.value))}
                  className="min-h-[38px] px-3 rounded-xl bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
                >
                  {seasons.map((s) => (
                    <option key={s} value={String(s)}>Season {s}</option>
                  ))}
                </select>
              )}
            </div>
            <div className="space-y-1.5 max-h-[260px] overflow-y-auto">
              {seasonEpisodes.map((ep) => {
                const key = `${ep.season}-${ep.episode}`;
                const done = Boolean(watchedMap[key]);
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#111827] border border-[#1F2D45]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onUpsertState(item, {
                          watchedEpisodes: { ...watchedMap, [key]: !done },
                          status: status === 'completed' ? 'completed' : 'watching',
                          lastSeason: ep.season,
                          lastEpisode: ep.episode,
                        })
                      }
                      aria-label={`Mark S${ep.season}E${ep.episode} watched`}
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                        done
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : 'bg-[#0A0F1A] border-[#1F2D45] text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-100 truncate">
                        <span className="font-mono text-cyan-300 mr-1.5 tabular-nums">
                          E{String(ep.episode).padStart(2, '0')}
                        </span>
                        {ep.title}
                      </p>
                      {ep.runtimeMin ? (
                        <p className="text-[10px] text-slate-400 font-mono tabular-nums">{ep.runtimeMin} min</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => onPlay(item, ep.season, ep.episode)}
                      aria-label={`Play S${ep.season}E${ep.episode}`}
                      className="w-10 h-10 rounded-lg bg-cyan-400 text-slate-950 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Recommend / Send to family profile */}
        {otherProfiles.length > 0 && (
          <div className="flex items-center gap-2 border-t border-[#1F2D45] pt-4">
            <span className="text-xs text-slate-400 shrink-0">Send to:</span>
            <select
              value={copyTargetId}
              onChange={(e) => setCopyTargetId(e.target.value)}
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
            >
              {otherProfiles.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => copyTargetId && onCopyToProfile(copyTargetId, item)}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] text-xs font-medium text-slate-100 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Send
            </button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
