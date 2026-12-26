import { useState, useEffect } from 'react';
import {
  X,
  Play,
  Heart,
  Bookmark,
  Check,
  AlertTriangle,
  ExternalLink,
  Copy,
  Trash2,
  Clock,
} from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import { buildDoubleFeaturePairings } from '../utils/recommendations';
import { formatTimestamp, parseTimestamp } from '../utils/stats';
import type { MediaItem, Profile, ProfileItemState, WatchPriority, WatchStatus } from '../types';

const VIBE_OPTIONS = ['Cozy', 'Mind-bending', 'Slow burn', 'Tense', 'Funny', 'Visual feast', 'Late night', 'Emotional'];
const MOOD_OPTIONS = ['Loved it', 'Mind-blown', 'Cozy', 'Thrilled', 'Moved', 'Meh'];

interface TitleDetailModalProps {
  item: MediaItem;
  detailsLoading: boolean;
  state?: ProfileItemState;
  catalog: MediaItem[];
  otherProfiles: Profile[];
  onClose: () => void;
  onPlay: (item: MediaItem, season?: number, episode?: number) => void;
  onUpsertState: (item: MediaItem, patch: Partial<ProfileItemState>) => void;
  onRemoveState: (itemId: string, title: string) => void;
  onFilterByCredit: (credit: string) => void;
  onOpenItem: (item: MediaItem) => void;
  onCopyToProfile: (targetProfileId: string, item: MediaItem) => void;
}

export function TitleDetailModal({
  item,
  detailsLoading,
  state,
  catalog,
  otherProfiles,
  onClose,
  onPlay,
  onUpsertState,
  onRemoveState,
  onFilterByCredit,
  onOpenItem,
  onCopyToProfile,
}: TitleDetailModalProps) {
  const [notesDraft, setNotesDraft] = useState(state?.notes || '');
  const [selectedSeason, setSelectedSeason] = useState(state?.lastSeason || 1);
  const [epNoteKey, setEpNoteKey] = useState<string | null>(null);
  const [epNoteText, setEpNoteText] = useState('');
  const [epTimeText, setEpTimeText] = useState('');
  const [copyTargetId, setCopyTargetId] = useState(otherProfiles[0]?.id || '');

  useEffect(() => {
    setNotesDraft(state?.notes || '');
  }, [item.id, state?.notes]);

  const episodes = item.episodes || [];
  const seasons = Array.from(new Set(episodes.map((e) => e.season))).sort((a, b) => a - b);
  const activeSeason = seasons.includes(selectedSeason) ? selectedSeason : seasons[0] || 1;
  const seasonEpisodes = episodes.filter((e) => e.season === activeSeason);

  const doubleFeatures = buildDoubleFeaturePairings(item, catalog, 3);
  const watchedMap = state?.watchedEpisodes || {};

  const status: WatchStatus | undefined = state?.status;
  const priority: WatchPriority = state?.priority || 'normal';
  const vibeTags = state?.vibeTags || [];

  const toggleVibe = (tag: string) => {
    const next = vibeTags.includes(tag) ? vibeTags.filter((v) => v !== tag) : [...vibeTags, tag];
    onUpsertState(item, { vibeTags: next, status: status || 'watchlist' });
  };

  const toggleEpisode = (s: number, e: number) => {
    const key = `${s}-${e}`;
    const nextMap = { ...watchedMap, [key]: !watchedMap[key] };
    onUpsertState(item, {
      watchedEpisodes: nextMap,
      status: status === 'completed' ? 'completed' : 'watching',
      lastSeason: s,
      lastEpisode: e,
    });
  };

  const openEpEditor = (s: number, e: number) => {
    const key = `${s}-${e}`;
    const existing = state?.episodeNotes?.[key];
    setEpNoteKey(key);
    setEpNoteText(existing?.note || '');
    setEpTimeText(existing?.timestampSec ? formatTimestamp(existing.timestampSec) : '');
  };

  const saveEpNote = (s: number, e: number) => {
    const key = `${s}-${e}`;
    const nextNotes = {
      ...(state?.episodeNotes || {}),
      [key]: {
        note: epNoteText.trim(),
        timestampSec: parseTimestamp(epTimeText),
        updatedAt: new Date().toISOString(),
      },
    };
    onUpsertState(item, {
      episodeNotes: nextNotes,
      lastSeason: s,
      lastEpisode: e,
      status: status || 'watching',
    });
    setEpNoteKey(null);
  };

  const handleSetStatus = (nextStatus: WatchStatus) => {
    onUpsertState(item, {
      status: nextStatus,
      completedAt: nextStatus === 'completed' ? new Date().toISOString() : state?.completedAt,
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 flex items-start justify-center overflow-y-auto p-5 sm:p-8 lg:p-12"
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} details`}
    >
      <div className="relative w-full max-w-4xl bg-[#0D1322] border border-[#1F2D45] rounded-2xl overflow-hidden my-4 sm:my-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close title details"
          className="absolute top-5 right-5 z-10 w-12 h-12 rounded-xl bg-[#0A0F1A]/90 border border-[#1F2D45] text-slate-100 hover:border-cyan-400 hover:bg-[#162032] flex items-center justify-center"
        >
          <X className="w-6 h-6" aria-hidden="true" />
        </button>

        <div className="p-6 sm:p-8 space-y-8">
          {/* Header Split */}
          <div className="grid md:grid-cols-[220px_1fr] gap-6">
            <div className="w-44 md:w-full mx-auto md:mx-0">
              <MediaPoster src={item.posterUrl} alt={item.title} type={item.type} />
            </div>

            <div className="space-y-4 min-w-0">
              <div className="space-y-1.5 pr-10">
                <p className="text-xs font-medium text-cyan-300 tabular-nums">
                  {item.type.toUpperCase()} · {item.year}
                  {item.runtimeMin > 0 ? ` · ${item.runtimeMin} min` : ''}
                  {item.rating > 0 ? ` · ${item.rating.toFixed(1)}/10` : ''}
                </p>
                <h2 className="font-display text-3xl font-semibold text-white leading-tight">{item.title}</h2>
                <p className="text-xs text-slate-400">{item.genres.join(' · ')}</p>
              </div>

              {/* Trigger / Content Warnings */}
              {item.triggerWarnings.length > 0 && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-400/40 text-amber-200 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" aria-hidden="true" />
                  <div>
                    <span className="font-semibold">Content warnings: </span>
                    <span>{item.triggerWarnings.join(', ')}</span>
                  </div>
                </div>
              )}

              <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">{item.overview}</p>

              {/* Primary Actions */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onPlay(item, state?.lastSeason || 1, state?.lastEpisode || 1)}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center gap-2"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  {state?.status === 'watching' && item.type !== 'movie'
                    ? `Watch S${state.lastSeason || 1} E${state.lastEpisode || 1}`
                    : 'Watch now'}
                </button>

                <button
                  type="button"
                  onClick={() => handleSetStatus(status === 'watchlist' ? 'watching' : 'watchlist')}
                  className={`min-h-[44px] px-4 py-2.5 rounded-lg border text-sm font-medium flex items-center gap-2 ${
                    status === 'watchlist' || status === 'watching'
                      ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:border-slate-500'
                  }`}
                >
                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                  {status === 'watchlist' ? 'In Watchlist' : status === 'watching' ? 'Watching' : 'Add to Watchlist'}
                </button>

                <button
                  type="button"
                  onClick={() => handleSetStatus('completed')}
                  className={`min-h-[44px] px-4 py-2.5 rounded-lg border text-sm font-medium flex items-center gap-2 ${
                    status === 'completed'
                      ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:border-slate-500'
                  }`}
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Watched
                </button>

                <button
                  type="button"
                  onClick={() => onUpsertState(item, { loved: !state?.loved, status: status || 'completed' })}
                  aria-label={state?.loved ? 'Remove from loved' : 'Mark as loved'}
                  className={`min-h-[44px] px-3.5 py-2.5 rounded-lg border flex items-center gap-1.5 text-sm ${
                    state?.loved
                      ? 'bg-rose-500/15 border-rose-400 text-rose-200'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${state?.loved ? 'fill-current' : ''}`} aria-hidden="true" />
                  Love
                </button>

                {item.trailerUrl && (
                  <a
                    href={item.trailerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-slate-200 text-sm font-medium hover:border-cyan-400/70 flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    Trailer
                  </a>
                )}
              </div>

              {/* Clickable Credits (Actor / Director / Studio) */}
              <div className="space-y-2 pt-2 text-xs">
                {item.directors.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-400">Director / Creator:</span>
                    {item.directors.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          onFilterByCredit(d);
                          onClose();
                        }}
                        className="text-cyan-300 hover:underline font-medium"
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                )}
                {item.studio && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-400">Studio / Network:</span>
                    <button
                      type="button"
                      onClick={() => {
                        onFilterByCredit(item.studio || '');
                        onClose();
                      }}
                      className="text-cyan-300 hover:underline font-medium"
                    >
                      {item.studio}
                    </button>
                  </div>
                )}
                {item.cast.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-slate-400">Cast:</span>
                    {item.cast.slice(0, 8).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          onFilterByCredit(c);
                          onClose();
                        }}
                        className="text-slate-200 hover:text-cyan-300 hover:underline"
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                )}
                {detailsLoading && <p className="text-slate-500">Loading cast &amp; episodes…</p>}
              </div>
            </div>
          </div>

          {/* Priority, Rating, Mood Check-In, Vibe Tags & Notes */}
          <div className="grid lg:grid-cols-2 gap-6 border-t border-[#1F2D45] pt-6">
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-400">Priority queue</span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#111827] border border-[#1F2D45] rounded-lg">
                    {(['high', 'normal', 'someday'] as WatchPriority[]).map((pr) => (
                      <button
                        key={pr}
                        type="button"
                        onClick={() => onUpsertState(item, { priority: pr, status: status || 'watchlist' })}
                        className={`min-h-[34px] rounded-md text-xs font-medium capitalize ${
                          priority === pr ? 'bg-[#162032] text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {pr}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="detail-rating" className="block text-xs font-medium text-slate-400">
                    Your rating (1–10)
                  </label>
                  <select
                    id="detail-rating"
                    value={state?.rating ? String(state.rating) : ''}
                    onChange={(e) =>
                      onUpsertState(item, {
                        rating: e.target.value ? Number(e.target.value) : undefined,
                        status: status || 'completed',
                      })
                    }
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100"
                  >
                    <option value="">Not rated</option>
                    {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={String(n)}>{n} / 10</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-400">Post-watch mood check-in</span>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_OPTIONS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpsertState(item, { reactionMood: m, status: status || 'completed' })}
                      className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-medium ${
                        state?.reactionMood === m
                          ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                          : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-400">Vibe tags</span>
                <div className="flex flex-wrap gap-1.5">
                  {VIBE_OPTIONS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => toggleVibe(v)}
                      className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs ${
                        vibeTags.includes(v)
                          ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                          : 'bg-[#111827] border-[#1F2D45] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <label htmlFor="detail-notes" className="block text-xs font-medium text-slate-400">
                Personal notes
              </label>
              <textarea
                id="detail-notes"
                rows={4}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                onBlur={() => {
                  if (notesDraft !== (state?.notes || '')) {
                    onUpsertState(item, { notes: notesDraft, status: status || 'watchlist' });
                  }
                }}
                placeholder="Thoughts, favorite quotes, or why you want to watch this…"
                className="w-full p-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {otherProfiles.length > 0 && (
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Choose profile to copy to"
                      value={copyTargetId}
                      onChange={(e) => setCopyTargetId(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-200"
                    >
                      {otherProfiles.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => copyTargetId && onCopyToProfile(copyTargetId, item)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs text-slate-200 flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy
                    </button>
                  </div>
                )}

                {state && (
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveState(item.id, item.title);
                      onClose();
                    }}
                    className="min-h-[38px] px-3 rounded-lg bg-rose-500/10 border border-rose-400/40 text-rose-300 text-xs font-medium flex items-center gap-1.5 hover:bg-rose-500/20"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove from list
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Season & Episode List with Notes + Timestamp Resume Bookmarks */}
          {item.type !== 'movie' && episodes.length > 0 && (
            <div className="space-y-4 border-t border-[#1F2D45] pt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-white">Episodes &amp; Timestamp Bookmarks</h3>
                {seasons.length > 1 && (
                  <select
                    aria-label="Select season"
                    value={String(activeSeason)}
                    onChange={(e) => setSelectedSeason(Number(e.target.value))}
                    className="min-h-[38px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] text-xs text-slate-100"
                  >
                    {seasons.map((s) => (
                      <option key={s} value={String(s)}>Season {s}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                {seasonEpisodes.map((ep) => {
                  const key = `${ep.season}-${ep.episode}`;
                  const done = Boolean(watchedMap[key]);
                  const epMeta = state?.episodeNotes?.[key];
                  const isEditing = epNoteKey === key;

                  return (
                    <div
                      key={key}
                      className="rounded-lg bg-[#111827] border border-[#1F2D45] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleEpisode(ep.season, ep.episode)}
                            aria-label={`Mark S${ep.season}E${ep.episode} as ${done ? 'unwatched' : 'watched'}`}
                            className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${
                              done
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                : 'bg-[#0A0F1A] border-[#1F2D45] text-transparent hover:border-cyan-400'
                            }`}
                          >
                            <Check className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-100 truncate">
                              <span className="font-mono text-xs text-cyan-300 mr-2 tabular-nums">
                                E{String(ep.episode).padStart(2, '0')}
                              </span>
                              {ep.title}
                            </p>
                            <p className="text-xs text-slate-400 tabular-nums">
                              {ep.airDate || 'Aired'}
                              {ep.runtimeMin ? ` · ${ep.runtimeMin} min` : ''}
                              {epMeta?.timestampSec ? ` · Bookmark ${formatTimestamp(epMeta.timestampSec)}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => (isEditing ? setEpNoteKey(null) : openEpEditor(ep.season, ep.episode))}
                            className="min-h-[34px] px-2.5 rounded-md bg-[#0A0F1A] border border-[#1F2D45] text-xs text-slate-300 hover:border-cyan-400/70 flex items-center gap-1"
                          >
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            Note
                          </button>
                          <button
                            type="button"
                            onClick={() => onPlay(item, ep.season, ep.episode)}
                            className="min-h-[34px] px-3 rounded-md bg-cyan-400 text-slate-950 font-semibold text-xs hover:bg-cyan-300 flex items-center gap-1"
                          >
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                            Play
                          </button>
                        </div>
                      </div>

                      {epMeta?.note && !isEditing && (
                        <p className="text-xs text-slate-300 pl-10">{epMeta.note}</p>
                      )}

                      {isEditing && (
                        <div className="pl-10 pt-1 flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={epNoteText}
                            onChange={(e) => setEpNoteText(e.target.value)}
                            placeholder="Episode note…"
                            className="flex-1 min-h-[36px] px-3 rounded-md bg-[#0A0F1A] border border-[#1F2D45] text-xs text-slate-100"
                          />
                          <input
                            type="text"
                            value={epTimeText}
                            onChange={(e) => setEpTimeText(e.target.value)}
                            placeholder="MM:SS"
                            className="w-24 min-h-[36px] px-3 rounded-md bg-[#0A0F1A] border border-[#1F2D45] text-xs font-mono text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => saveEpNote(ep.season, ep.episode)}
                            className="min-h-[36px] px-3 rounded-md bg-cyan-400 text-slate-950 text-xs font-semibold"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Double-Feature Pairing Suggestions */}
          {doubleFeatures.length > 0 && (
            <div className="space-y-3 border-t border-[#1F2D45] pt-6">
              <h3 className="font-display text-lg font-semibold text-white">Double-feature pairings</h3>
              <div className="grid sm:grid-cols-3 gap-3">
                {doubleFeatures.map((pair) => (
                  <button
                    key={pair.item.id}
                    type="button"
                    onClick={() => onOpenItem(pair.item)}
                    className="flex gap-3 p-2.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-left"
                  >
                    <div className="w-14 shrink-0">
                      <MediaPoster src={pair.item.posterUrl} alt={pair.item.title} type={pair.item.type} />
                    </div>
                    <div className="min-w-0 py-0.5 space-y-1">
                      <p className="text-sm font-semibold text-slate-100 truncate">{pair.item.title}</p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {pair.item.year} · {pair.item.runtimeMin} min
                      </p>
                      <p className="text-xs text-cyan-300/90 line-clamp-2">{pair.reason}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
