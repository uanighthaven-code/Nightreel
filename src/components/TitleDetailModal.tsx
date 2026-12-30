import { useState, useEffect, useMemo, useRef } from 'react';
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
  Zap,
  Moon,
  Sun,
  Layers,
  Timer,
} from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import { fetchCollection } from '../lib/catalog';
import { useRemoteFocusTrap } from '../hooks/useRemoteFocusTrap';
import {
  buildDoubleFeaturePairings,
  findSimilarVibeTitles,
  franchiseKey,
  type VibeShiftMode,
} from '../utils/recommendations';
import { computeBingeMath, computeEpisodeProgress, formatTimestamp, parseTimestamp } from '../utils/stats';
import type { MediaItem, Profile, ProfileItemState, WatchPriority, WatchStatus } from '../types';

const VIBE_OPTIONS = ['Cozy', 'Mind-bending', 'Slow burn', 'Tense', 'Funny', 'Visual feast', 'Late night', 'Emotional'];
const MOOD_OPTIONS = ['Loved it', 'Mind-blown', 'Cozy', 'Thrilled', 'Moved', 'Meh'];
const BINGE_PACES = [
  { label: '1 ep/night', epsPerDay: 1 },
  { label: '2 eps/night', epsPerDay: 2 },
  { label: '3 eps/night', epsPerDay: 3 },
  { label: 'Weekend binge', epsPerDay: 5 },
];

interface TitleDetailModalProps {
  item: MediaItem;
  detailsLoading: boolean;
  state?: ProfileItemState;
  itemStates: Record<string, ProfileItemState>;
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
  itemStates,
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
  const [bingePace, setBingePace] = useState(2);
  const [vibeMode, setVibeMode] = useState<VibeShiftMode | null>(null);
  const [collectionData, setCollectionData] = useState<{ name: string; parts: MediaItem[] } | null>(null);
  const [collectionLoading, setCollectionLoading] = useState(false);
  const [franchiseOrder, setFranchiseOrder] = useState<'release' | 'latest'>('release');
  const modalRef = useRef<HTMLDivElement>(null);
  const watchBtnRef = useRef<HTMLButtonElement>(null);

  useRemoteFocusTrap({
    containerRef: modalRef,
    active: true,
    initialSelector: '[data-tv-primary="true"]',
  });

  useEffect(() => {
    setNotesDraft(state?.notes || '');
  }, [item.id, state?.notes]);

  useEffect(() => {
    setSelectedSeason(state?.lastSeason || 1);
    setEpNoteKey(null);
    setEpNoteText('');
    setEpTimeText('');
    // Only reset when switching to a different title so editing notes/progress stays stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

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

  useEffect(() => {
    const t = window.setTimeout(() => {
      watchBtnRef.current?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(t);
  }, [item.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName;
      if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onPlay(item, state?.lastSeason || 1, state?.lastEpisode || 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, state?.lastSeason, state?.lastEpisode, onPlay]);

  useEffect(() => {
    setVibeMode(null);
    setCollectionData(null);
    setFranchiseOrder('release');
    if (!item.collectionId) return;
    let alive = true;
    setCollectionLoading(true);
    fetchCollection(item.collectionId)
      .then((res) => {
        if (alive && res && res.parts.length >= 2) {
          setCollectionData({ name: res.name, parts: res.parts });
        }
      })
      .finally(() => {
        if (alive) setCollectionLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [item.id, item.collectionId]);

  const episodes = item.episodes || [];
  const seasons = Array.from(new Set(episodes.map((e) => e.season))).sort((a, b) => a - b);
  const activeSeason = seasons.includes(selectedSeason) ? selectedSeason : seasons[0] || 1;
  const seasonEpisodes = episodes.filter((e) => e.season === activeSeason);

  const doubleFeatures = useMemo(() => buildDoubleFeaturePairings(item, catalog, 3), [item, catalog]);
  const vibeMatches = useMemo(
    () => (vibeMode ? findSimilarVibeTitles(item, vibeMode, catalog, 4) : []),
    [item, vibeMode, catalog]
  );
  const bingeMath = useMemo(() => computeBingeMath(item, state), [item, state]);
  const showProgress = useMemo(
    () => (item.type !== 'movie' ? computeEpisodeProgress(state, item) : null),
    [item, state]
  );

  const franchiseEntries = useMemo(() => {
    if (collectionData && collectionData.parts.length >= 2) {
      const list = [...collectionData.parts];
      return franchiseOrder === 'release' ? list : list.reverse();
    }
    const fk = franchiseKey(item.title);
    if (!fk) return [];
    const matched = catalog
      .filter((c) => franchiseKey(c.title) === fk)
      .sort((a, b) => (a.year || 9999) - (b.year || 9999));
    if (matched.length < 2) return [];
    return franchiseOrder === 'release' ? matched : [...matched].reverse();
  }, [collectionData, catalog, item.title, franchiseOrder]);

  const franchiseLabel = collectionData?.name || `${item.title.replace(/[:\-–—].*$/, '').trim()} Watch Guide`;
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
      ref={modalRef}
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
          className="absolute top-5 right-5 z-10 w-12 h-12 rounded-xl bg-[#0A0F1A]/90 border border-[#1F2D45] text-slate-100 hover:border-cyan-400 hover:bg-[#162032] flex items-center justify-center cursor-pointer focus:outline-none focus:ring-[3px] focus:ring-cyan-400 focus:ring-offset-2 focus:ring-offset-[#0D1322]"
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
                  ref={watchBtnRef}
                  type="button"
                  data-tv-primary="true"
                  onClick={() => onPlay(item, state?.lastSeason || 1, state?.lastEpisode || 1)}
                  className="min-h-[48px] px-6 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-sm hover:bg-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.22)] flex items-center gap-2 cursor-pointer transition-transform focus:outline-none focus-visible:ring-[3px] focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D1322] focus-visible:scale-[1.03]"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  {state?.status === 'watching' && item.type !== 'movie'
                    ? `Watch S${state.lastSeason || 1} E${state.lastEpisode || 1}`
                    : 'Watch now'}
                </button>

                <button
                  type="button"
                  onClick={() => handleSetStatus(status === 'watchlist' ? 'watching' : 'watchlist')}
                  className={`min-h-[46px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 cursor-pointer focus:outline-none focus-visible:ring-[3px] focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D1322] ${
                    status === 'watchlist' || status === 'watching'
                      ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:border-slate-500'
                  }`}
                >
                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                  {status === 'watchlist' ? 'In Watchlist' : status === 'watching' ? 'Watching' : 'Watchlist'}
                </button>

                <button
                  type="button"
                  onClick={() => handleSetStatus('completed')}
                  className={`min-h-[46px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 cursor-pointer focus:outline-none focus-visible:ring-[3px] focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D1322] ${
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
                  className={`min-h-[46px] px-4 py-2 rounded-xl border flex items-center gap-1.5 text-sm cursor-pointer focus:outline-none focus-visible:ring-[3px] focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D1322] ${
                    state?.loved
                      ? 'bg-rose-500/15 border-rose-400 text-rose-200'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${state?.loved ? 'fill-current' : ''}`} aria-hidden="true" />
                  Love
                </button>

                {safeTrailerUrl && (
                  <a
                    href={safeTrailerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[46px] px-4 py-2 rounded-xl bg-[#111827] border border-[#1F2D45] text-slate-200 text-sm font-medium hover:border-cyan-400/70 flex items-center gap-1.5 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D1322]"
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
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400">Recommend to:</span>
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
                      className="min-h-[38px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Send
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

          {/* Smart Binge Math (TV & Anime) */}
          {bingeMath && (
            <div className="rounded-2xl bg-[#111827] border border-[#1F2D45] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Timer className="w-5 h-5 text-cyan-400" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-white">Smart Binge Math</h3>
                </div>
                {showProgress && showProgress.total > 0 && (
                  <span className="font-mono text-xs text-cyan-300 tabular-nums">
                    {showProgress.watched} / {showProgress.total} eps ({showProgress.percent}%)
                  </span>
                )}
              </div>

              {showProgress && showProgress.total > 0 && (
                <div className="h-2 rounded-full bg-[#0A0F1A] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${showProgress.percent >= 100 ? 'bg-emerald-400' : 'bg-cyan-400'}`}
                    style={{ width: `${showProgress.percent}%` }}
                  />
                </div>
              )}

              {bingeMath.remainingEpisodes === 0 ? (
                <p className="text-sm text-emerald-300 font-medium">All caught up on this series.</p>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <p className="text-sm text-slate-200 tabular-nums">
                      <span className="font-mono font-semibold text-white">{bingeMath.remainingEpisodes}</span> episodes left ·{' '}
                      <span className="font-mono font-semibold text-cyan-300">{bingeMath.formattedTotal}</span> total
                      <span className="text-slate-400 text-xs"> (~{bingeMath.avgRuntimeMin} min/ep)</span>
                    </p>
                    <p className="text-base font-display font-semibold text-white tabular-nums">
                      Finish in{' '}
                      <span className="text-emerald-300">{bingeMath.daysAtPace(bingePace)}</span>{' '}
                      {bingeMath.daysAtPace(bingePace) === 1 ? 'day' : 'days'} at {bingePace}{' '}
                      {bingePace === 1 ? 'ep/day' : 'eps/day'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {BINGE_PACES.map((pace) => (
                      <button
                        key={pace.epsPerDay}
                        type="button"
                        onClick={() => setBingePace(pace.epsPerDay)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
                          bingePace === pace.epsPerDay
                            ? 'bg-cyan-400 text-slate-950 border-cyan-400 font-semibold'
                            : 'bg-[#0A0F1A] border-[#1F2D45] text-slate-300 hover:border-cyan-400/70'
                        }`}
                      >
                        {pace.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Franchise / Watch-Order Guide */}
          {(collectionLoading || franchiseEntries.length >= 2) && (
            <div className="space-y-3 border-t border-[#1F2D45] pt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-emerald-400" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-white">
                    {collectionLoading && franchiseEntries.length < 2 ? 'Loading watch order…' : franchiseLabel}
                  </h3>
                </div>
                {franchiseEntries.length >= 2 && (
                  <div className="flex items-center gap-1 p-1 bg-[#111827] border border-[#1F2D45] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setFranchiseOrder('release')}
                      className={`min-h-[36px] px-3 rounded-md text-xs font-medium whitespace-nowrap ${
                        franchiseOrder === 'release' ? 'bg-[#162032] text-emerald-300' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Release order
                    </button>
                    <button
                      type="button"
                      onClick={() => setFranchiseOrder('latest')}
                      className={`min-h-[36px] px-3 rounded-md text-xs font-medium whitespace-nowrap ${
                        franchiseOrder === 'latest' ? 'bg-[#162032] text-emerald-300' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Latest first
                    </button>
                  </div>
                )}
              </div>

              {franchiseEntries.length >= 2 && (
                <div className="space-y-2">
                  {franchiseEntries.map((entry, idx) => {
                    const entryState = itemStates[entry.id];
                    const isWatched = entryState?.status === 'completed';
                    const isCurrent = entry.id === item.id;
                    return (
                      <div
                        key={entry.id}
                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                          isCurrent
                            ? 'bg-cyan-400/10 border-cyan-400/60'
                            : 'bg-[#111827] border-[#1F2D45]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              onUpsertState(entry, {
                                status: isWatched ? 'watchlist' : 'completed',
                                completedAt: isWatched ? undefined : new Date().toISOString(),
                              })
                            }
                            aria-label={`Mark ${entry.title} as ${isWatched ? 'unwatched' : 'watched'}`}
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                              isWatched
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                : 'bg-[#0A0F1A] border-[#1F2D45] text-transparent hover:border-cyan-400'
                            }`}
                          >
                            <Check className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <span className="font-mono text-xs text-slate-500 w-5 shrink-0 tabular-nums">
                            {idx + 1}.
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenItem(entry)}
                            className="min-w-0 text-left hover:text-cyan-200"
                          >
                            <p className={`text-sm font-semibold truncate ${isCurrent ? 'text-cyan-200' : 'text-slate-100'}`}>
                              {entry.title}
                            </p>
                            <p className="text-xs text-slate-400 font-mono tabular-nums">
                              {entry.year}
                              {entry.rating > 0 ? ` · ${entry.rating.toFixed(1)}/10` : ''}
                              {isCurrent ? ' · Viewing now' : ''}
                            </p>
                          </button>
                        </div>
                        {!isCurrent && (
                          <button
                            type="button"
                            onClick={() => onOpenItem(entry)}
                            className="min-h-[36px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400 text-xs text-slate-200 shrink-0"
                          >
                            Open
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Similar Vibe Finder */}
          <div className="space-y-3 border-t border-[#1F2D45] pt-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-white">Similar Vibe Finder</h3>
                <p className="text-xs text-slate-400">Shift the mood from {item.title} and jump straight to a match.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {([
                  { id: 'faster', label: 'Faster-paced', Icon: Zap },
                  { id: 'darker', label: 'Darker', Icon: Moon },
                  { id: 'feel-good', label: 'More feel-good', Icon: Sun },
                ] as const).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setVibeMode((prev) => (prev === id ? null : id))}
                    className={`min-h-[42px] px-3.5 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
                      vibeMode === id
                        ? 'bg-cyan-400 text-slate-950 border-cyan-400 font-semibold'
                        : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:border-cyan-400/70'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {vibeMode && vibeMatches.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                {vibeMatches.map((match) => (
                  <button
                    key={match.item.id}
                    type="button"
                    onClick={() => onOpenItem(match.item)}
                    className="flex gap-3 p-2.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-left"
                  >
                    <div className="w-14 shrink-0">
                      <MediaPoster src={match.item.posterUrl} alt={match.item.title} type={match.item.type} />
                    </div>
                    <div className="min-w-0 py-0.5 space-y-1">
                      <p className="text-sm font-semibold text-slate-100 truncate">{match.item.title}</p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {match.item.year} · {match.item.runtimeMin} min
                      </p>
                      <p className="text-xs text-cyan-300/90 line-clamp-2">{match.reason}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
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
                            className="min-h-[38px] px-3.5 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs hover:bg-cyan-300 flex items-center gap-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-[#111827]"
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
