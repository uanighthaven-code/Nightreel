import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  RotateCw,
  Shield,
  ShieldOff,
  SkipForward,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  POPUP_SHIELD_SANDBOX,
  buildSourceUrl,
  getNextSandboxSourceId,
  getSandboxSources,
  pickBestSandboxSourceId,
} from '../utils/sources';
import type { MediaItem, Profile, ProfileItemState, Room, SourceSettings } from '../types';

const QUICK_MOODS = ['Loved it', 'Mind-blown', 'Cozy', 'Thrilled', 'Moved', 'Meh'];
const IDLE_HIDE_MS = 6000;

interface TvPlayerProps {
  item: MediaItem;
  initialSeason: number;
  initialEpisode: number;
  profile: Profile;
  room: Room | null;
  itemState?: ProfileItemState;
  sourceSettings: SourceSettings;
  onClose: () => void;
  onOpenFullControls: () => void;
  onRecordPlayback: (
    item: MediaItem,
    season: number,
    episode: number,
    sourceId: string,
    timestampSec?: number
  ) => void;
  onMarkEpisodeComplete: (item: MediaItem, season: number, episode: number) => void;
  onSaveMoodCheckIn: (item: MediaItem, mood: string, rating?: number) => void;
  onCancelSyncTimer: () => void;
}

export function TvPlayer({
  item,
  initialSeason,
  initialEpisode,
  profile,
  room,
  itemState,
  sourceSettings,
  onClose,
  onOpenFullControls,
  onRecordPlayback,
  onMarkEpisodeComplete,
  onSaveMoodCheckIn,
  onCancelSyncTimer,
}: TvPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const idleTimerRef = useRef<number | null>(null);
  const hoveringChromeRef = useRef(false);

  const [season, setSeason] = useState(initialSeason);
  const [episode, setEpisode] = useState(initialEpisode);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [shieldEnabled, setShieldEnabled] = useState(true);
  const [stalled, setStalled] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [showEpisodePicker, setShowEpisodePicker] = useState(false);
  const [showMoodCheck, setShowMoodCheck] = useState(false);
  const [showServerMenu, setShowServerMenu] = useState(false);
  const [autoNextRemaining, setAutoNextRemaining] = useState<number | null>(null);
  const [syncRemainingSec, setSyncRemainingSec] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const sandboxSources = useMemo(() => getSandboxSources(sourceSettings), [sourceSettings]);

  const [sourceId, setSourceId] = useState(() =>
    pickBestSandboxSourceId(item, sourceSettings, itemState?.lastSourceId)
  );

  const activeSource =
    sandboxSources.find((s) => s.id === sourceId) || sandboxSources[0];

  const nextSource = useMemo(() => {
    const nextId = getNextSandboxSourceId(activeSource?.id || '', sourceSettings);
    return sandboxSources.find((s) => s.id === nextId) || null;
  }, [activeSource?.id, sandboxSources, sourceSettings]);

  const resolved = useMemo(
    () =>
      activeSource
        ? buildSourceUrl(activeSource, item, season, episode, sourceSettings.proxyPrefix)
        : { url: '', rawUrl: '', usesCustomDirect: false, missingExternalId: true, needsTmdbId: false },
    [activeSource, item, season, episode, sourceSettings.proxyPrefix]
  );

  const maxSeasons = Math.max(
    1,
    Math.min(30, item.totalSeasons || (item.episodes?.reduce((m, e) => Math.max(m, e.season), 1) ?? 1))
  );
  const seasonEpisodes = useMemo(() => {
    if (!item.episodes || item.episodes.length === 0) return [];
    return item.episodes.filter((ep) => ep.season === season).sort((a, b) => a.episode - b.episode);
  }, [item.episodes, season]);

  const episodeNumbers = useMemo(() => {
    if (seasonEpisodes.length > 0) return seasonEpisodes.map((e) => e.episode);
    const totalHint =
      maxSeasons === 1 && (item.totalEpisodes || itemState?.totalEpisodes)
        ? Math.min(60, Math.max(episode + 4, item.totalEpisodes || itemState?.totalEpisodes || 12))
        : Math.max(24, episode + 6);
    return Array.from({ length: totalHint }, (_, i) => i + 1);
  }, [seasonEpisodes, maxSeasons, item.totalEpisodes, itemState?.totalEpisodes, episode]);

  const currentEpWatched = Boolean(itemState?.watchedEpisodes?.[`${season}-${episode}`]);
  const isMovie = item.type === 'movie';
  const currentEpMeta = seasonEpisodes.find((e) => e.episode === episode);
  const overlayLockedOpen = showEpisodePicker || showMoodCheck || showServerMenu;

  const scheduleHide = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (hoveringChromeRef.current || overlayLockedOpen) return;
    idleTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, IDLE_HIDE_MS);
  }, [overlayLockedOpen]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    if (overlayLockedOpen) {
      setControlsVisible(true);
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    } else {
      scheduleHide();
    }
    return () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    };
  }, [overlayLockedOpen, scheduleHide]);

  // Stall fallback timer (if iframe does not emit load within 11s)
  useEffect(() => {
    setStalled(false);
    setLoadedOnce(false);
    const t = window.setTimeout(() => setStalled(true), 11000);
    return () => window.clearTimeout(t);
  }, [sourceId, season, episode, reloadNonce, shieldEnabled, resolved.url]);

  // Persist last working sandbox source & quick resume
  useEffect(() => {
    if (activeSource) {
      onRecordPlayback(item, season, episode, activeSource.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, season, episode, sourceId]);

  // Auto-next countdown
  useEffect(() => {
    if (autoNextRemaining === null) return;
    if (autoNextRemaining <= 0) {
      setAutoNextRemaining(null);
      setEpisode((ep) => ep + 1);
      return;
    }
    const t = window.setTimeout(() => setAutoNextRemaining((r) => (r !== null ? r - 1 : null)), 1000);
    return () => window.clearTimeout(t);
  }, [autoNextRemaining]);

  // Shared room sync countdown ticker
  useEffect(() => {
    const timer = room?.syncTimer;
    if (!timer || timer.itemId !== item.id) {
      setSyncRemainingSec(null);
      return;
    }
    const update = () => {
      const rem = Math.ceil((timer.targetEpochMs - Date.now()) / 1000);
      setSyncRemainingSec(rem > 0 ? rem : 0);
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [room?.syncTimer, item.id]);

  // Track fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleNextSource = () => {
    const nextId = getNextSandboxSourceId(activeSource?.id || '', sourceSettings);
    if (nextId) {
      setSourceId(nextId);
      setReloadNonce((n) => n + 1);
    }
    revealControls();
  };

  const handleStepEpisode = (delta: -1 | 1) => {
    if (isMovie) return;
    if (delta === -1) {
      if (episode > 1) {
        setEpisode((e) => e - 1);
      } else if (season > 1) {
        setSeason((s) => s - 1);
        setEpisode(1);
      }
    } else {
      setEpisode((e) => e + 1);
    }
    setAutoNextRemaining(null);
    revealControls();
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (el.requestFullscreen) {
      void el.requestFullscreen();
    }
    revealControls();
  };

  const handleFinishEpisode = () => {
    onMarkEpisodeComplete(item, season, episode);
    setShowMoodCheck(true);
    setShowEpisodePicker(false);
    setShowServerMenu(false);
    if (!isMovie && profile.autoNextEnabled) {
      setAutoNextRemaining(10);
    }
  };

  // TV remote / keyboard shortcuts (any key wakes floating controls cleanly)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      revealControls();
      const lower = e.key.toLowerCase();
      if (e.key === 'Escape') {
        if (showEpisodePicker) {
          setShowEpisodePicker(false);
        } else if (showServerMenu) {
          setShowServerMenu(false);
        } else if (showMoodCheck) {
          setShowMoodCheck(false);
        } else {
          onClose();
        }
      } else if (lower === 'n') {
        handleNextSource();
      } else if (lower === 'r') {
        setReloadNonce((n) => n + 1);
      } else if (lower === 'f') {
        toggleFullscreen();
      } else if (lower === 's') {
        setShieldEnabled((v) => !v);
      } else if (e.key === '[' && !isMovie) {
        handleStepEpisode(-1);
      } else if (e.key === ']' && !isMovie) {
        handleStepEpisode(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const chromeEnter = () => {
    hoveringChromeRef.current = true;
    setControlsVisible(true);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  };

  const chromeLeave = () => {
    hoveringChromeRef.current = false;
    scheduleHide();
  };

  return (
    <div
      ref={containerRef}
      onPointerMove={revealControls}
      className="fixed inset-0 z-50 bg-black text-white overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`TV Player: ${item.title}`}
    >
      {/* True Edge-to-Edge Full-Viewport Video Canvas */}
      {resolved.url ? (
        <iframe
          key={`tv-${sourceId}-${season}-${episode}-${reloadNonce}-${shieldEnabled ? 'shield' : 'open'}`}
          src={resolved.url}
          title={`${item.title} TV player via ${activeSource?.label || 'source'}`}
          className="absolute inset-0 w-full h-full border-0 bg-black"
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          referrerPolicy="origin"
          {...(shieldEnabled ? { sandbox: POPUP_SHIELD_SANDBOX } : {})}
          onLoad={() => {
            setLoadedOnce(true);
            setStalled(false);
          }}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center space-y-4">
          <h2 className="font-display text-2xl font-bold text-white">No sandbox source available</h2>
          <p className="text-sm text-white/70 max-w-sm">
            Open full controls to manage servers or enter a custom embed URL.
          </p>
          <button
            type="button"
            onClick={onOpenFullControls}
            className="min-h-[48px] px-6 rounded-full bg-white text-black font-semibold text-sm cursor-pointer"
          >
            Open full controls
          </button>
        </div>
      )}

      {/* Subtle Always-Reachable Corner Wake Handles (tiny footprint, never blocks video controls) */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Back to NightReel"
        className={`absolute top-5 left-6 z-30 w-11 h-11 rounded-full bg-black/55 hover:bg-black/85 border border-white/15 hover:border-cyan-400 text-white flex items-center justify-center cursor-pointer transition-opacity duration-200 ${
          controlsVisible ? 'opacity-0 pointer-events-none' : 'opacity-45 hover:opacity-100'
        }`}
      >
        <ArrowLeft className="w-5 h-5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={revealControls}
        aria-label="Show player controls"
        className={`absolute top-5 right-6 z-30 h-11 px-3.5 rounded-full bg-black/55 hover:bg-black/85 border border-white/15 hover:border-cyan-400 text-white/90 text-xs font-semibold flex items-center gap-2 cursor-pointer transition-opacity duration-200 ${
          controlsVisible ? 'opacity-0 pointer-events-none' : 'opacity-50 hover:opacity-100'
        }`}
      >
        <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
        Controls
      </button>

      {/* Top Netflix-Style Gradient Overlay (pointer-events-none on wrapper so video stays 100% clickable) */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/90 via-black/45 to-transparent px-6 sm:px-9 pt-5 pb-14 transition-[opacity,transform] duration-200 ease-out will-change-transform ${
          controlsVisible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-3'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          {/* Left: Back Arrow + Minimal Title */}
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto flex items-center gap-4 min-w-0"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="w-12 h-12 rounded-full bg-black/50 hover:bg-white/15 focus-visible:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-6 h-6" aria-hidden="true" />
            </button>
            <div className="min-w-0 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
              <h1 className="font-display text-lg sm:text-2xl font-bold text-white truncate leading-tight tracking-tight">
                {item.title}
              </h1>
              <p className="text-xs sm:text-sm text-white/75 truncate">
                {isMovie ? (
                  <span className="tabular-nums">
                    {item.year ? item.year : 'Movie'}
                    {item.runtimeMin ? ` · ${item.runtimeMin}m` : ''}
                  </span>
                ) : (
                  <span className="tabular-nums">
                    <span className="font-semibold text-white">S{season}:E{episode}</span>
                    {currentEpMeta?.title ? `  ${currentEpMeta.title}` : ''}
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* Right: Sleek Minimal Action Pills */}
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto flex items-center gap-2 shrink-0"
          >
            {/* Compact Sandbox Server Pill Strip */}
            <div
              className="hidden md:flex items-center rounded-full bg-black/55 border border-white/15 p-1 gap-0.5"
              role="group"
              aria-label="Sandboxed TV servers"
            >
              {sandboxSources.map((src) => {
                const active = activeSource?.id === src.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => {
                      setSourceId(src.id);
                      setReloadNonce((n) => n + 1);
                      revealControls();
                    }}
                    aria-pressed={active}
                    className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-white text-black'
                        : 'text-white/80 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        active ? 'bg-emerald-600' : 'bg-emerald-400'
                      }`}
                      aria-hidden="true"
                    />
                    {src.label}
                  </button>
                );
              })}
            </div>

            {/* Mobile/Compact Server Switcher Button */}
            <button
              type="button"
              onClick={() => {
                setShowServerMenu((v) => !v);
                setShowEpisodePicker(false);
                setShowMoodCheck(false);
              }}
              aria-expanded={showServerMenu}
              className="md:hidden min-h-[44px] px-3.5 rounded-full bg-black/60 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              {activeSource?.label}
            </button>

            <button
              type="button"
              onClick={() => {
                setReloadNonce((n) => n + 1);
                revealControls();
              }}
              aria-label="Reload video"
              title="Reload video (R)"
              className="w-11 h-11 rounded-full bg-black/50 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
            >
              <RotateCw className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title="Fullscreen (F)"
              className="w-11 h-11 rounded-full bg-black/50 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-5 h-5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowEpisodePicker(false);
                setShowServerMenu(false);
                setShowMoodCheck(false);
                hoveringChromeRef.current = false;
                setControlsVisible(false);
              }}
              aria-label="Hide controls"
              title="Hide controls"
              className="w-11 h-11 rounded-full bg-black/50 hover:bg-white/15 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* IMDb-only warning pill floated cleanly under title */}
        {resolved.needsTmdbId && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mt-3 inline-flex flex-wrap items-center gap-3 rounded-full bg-amber-500/25 border border-amber-400/50 px-4 py-2 text-xs sm:text-sm text-amber-100"
          >
            <span>{activeSource?.label} prefers TMDB IDs.</span>
            <button
              type="button"
              onClick={() => {
                const pm = sandboxSources.find((s) => s.supportsImdb);
                if (pm) {
                  setSourceId(pm.id);
                  setReloadNonce((n) => n + 1);
                } else {
                  handleNextSource();
                }
              }}
              className="px-3 py-1 rounded-full bg-amber-300 text-black font-semibold text-xs cursor-pointer"
            >
              Switch to VidSrc PM
            </button>
          </div>
        )}
      </div>

      {/* Compact Mobile Server Drawer */}
      {showServerMenu && (
        <div
          onPointerEnter={chromeEnter}
          onPointerLeave={chromeLeave}
          className="absolute top-20 right-6 z-30 rounded-2xl bg-[#111]/95 border border-white/15 p-2 flex flex-col gap-1 min-w-[180px] shadow-2xl"
        >
          {sandboxSources.map((src) => {
            const active = activeSource?.id === src.id;
            return (
              <button
                key={src.id}
                type="button"
                onClick={() => {
                  setSourceId(src.id);
                  setReloadNonce((n) => n + 1);
                  setShowServerMenu(false);
                }}
                className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                  active ? 'bg-white text-black' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <span>{src.label}</span>
                <Shield
                  className={`w-4 h-4 ${active ? 'text-emerald-600' : 'text-emerald-400'}`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Bottom Netflix-Style Floating Action Dock (floats cleanly ABOVE host seekbar so zero controls overlap) */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-[92px] z-20 px-6 sm:px-9 transition-[opacity,transform] duration-200 ease-out will-change-transform ${
          controlsVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
        }`}
      >
        {/* Slide-up Netflix-style Episode Drawer */}
        {!isMovie && showEpisodePicker && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mb-4 rounded-2xl bg-[#101012]/95 border border-white/15 p-4 sm:p-5 space-y-3 shadow-2xl max-w-5xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {Array.from({ length: maxSeasons }, (_, i) => i + 1).map((sNum) => (
                  <button
                    key={sNum}
                    type="button"
                    onClick={() => {
                      setSeason(sNum);
                      setEpisode(1);
                    }}
                    className={`min-h-[40px] px-4 rounded-full text-sm font-semibold cursor-pointer ${
                      season === sNum
                        ? 'bg-white text-black'
                        : 'bg-white/10 text-white/80 hover:bg-white/20 hover:text-white'
                    }`}
                  >
                    Season {sNum}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowEpisodePicker(false)}
                aria-label="Close episodes"
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
              {episodeNumbers.map((epNum) => {
                const watched = Boolean(itemState?.watchedEpisodes?.[`${season}-${epNum}`]);
                const active = episode === epNum;
                const epInfo = seasonEpisodes.find((e) => e.episode === epNum);
                return (
                  <button
                    key={epNum}
                    type="button"
                    onClick={() => {
                      setEpisode(epNum);
                      setShowEpisodePicker(false);
                    }}
                    className={`min-h-[56px] px-4 rounded-xl text-left flex flex-col justify-center shrink-0 cursor-pointer border ${
                      epInfo?.title ? 'min-w-[168px] max-w-[220px]' : 'min-w-[78px] items-center'
                    } ${
                      active
                        ? 'bg-white border-white text-black'
                        : watched
                          ? 'bg-white/10 border-emerald-400/50 text-white hover:bg-white/20'
                          : 'bg-white/10 border-transparent text-white/90 hover:bg-white/20'
                    }`}
                  >
                    <span className="text-xs font-mono font-bold tabular-nums flex items-center gap-1.5">
                      E{epNum}
                      {watched && !active && (
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      )}
                    </span>
                    {epInfo?.title && (
                      <span
                        className={`text-xs truncate mt-0.5 ${
                          active ? 'text-black/75' : 'text-white/65'
                        }`}
                      >
                        {epInfo.title}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Slide-up Quick Mood Check-in */}
        {showMoodCheck && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mb-4 rounded-2xl bg-[#101012]/95 border border-white/15 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 max-w-4xl shadow-2xl"
          >
            <p className="text-sm font-semibold text-white">
              How was {item.title}?
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {QUICK_MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onSaveMoodCheckIn(item, m, m === 'Loved it' ? 9 : m === 'Meh' ? 5 : undefined);
                    setShowMoodCheck(false);
                  }}
                  className="min-h-[40px] px-4 rounded-full bg-white/10 hover:bg-white hover:text-black text-sm font-medium text-white cursor-pointer"
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowMoodCheck(false)}
                className="min-h-[40px] px-3 text-sm text-white/60 hover:text-white cursor-pointer"
              >
                Skip
              </button>
            </div>
          </div>
        )}

        {/* Minimal Netflix Bottom Control Row */}
        <div
          className={`flex flex-wrap items-center gap-3 ${isMovie ? 'justify-end' : 'justify-between'}`}
        >
          {!isMovie && (
            <div
              onPointerEnter={chromeEnter}
              onPointerLeave={chromeLeave}
              className="pointer-events-auto inline-flex flex-wrap items-center gap-1.5 rounded-full bg-black/75 border border-white/15 p-1.5 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => handleStepEpisode(-1)}
                disabled={season === 1 && episode === 1}
                className="min-h-[42px] px-4 rounded-full hover:bg-white/15 disabled:opacity-35 disabled:pointer-events-none text-sm font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                Prev
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowEpisodePicker((v) => !v);
                  setShowMoodCheck(false);
                  setShowServerMenu(false);
                }}
                aria-expanded={showEpisodePicker}
                className={`min-h-[42px] px-4 rounded-full text-sm font-semibold flex items-center gap-2 cursor-pointer ${
                  showEpisodePicker
                    ? 'bg-white text-black'
                    : 'hover:bg-white/15 text-white'
                }`}
              >
                <Layers className="w-4 h-4" aria-hidden="true" />
                Episodes
              </button>

              <button
                type="button"
                onClick={() => handleStepEpisode(1)}
                className="min-h-[42px] px-4 rounded-full bg-white hover:bg-white/85 text-black text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                Next Ep
                <ChevronRight className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto inline-flex flex-wrap items-center gap-1.5 rounded-full bg-black/75 border border-white/15 p-1.5 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => {
                setShieldEnabled((v) => !v);
                revealControls();
              }}
              aria-pressed={shieldEnabled}
              className={`min-h-[42px] px-4 rounded-full text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                shieldEnabled
                  ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                  : 'text-white/75 hover:text-white hover:bg-white/10'
              }`}
            >
              {shieldEnabled ? (
                <Shield className="w-4 h-4 text-emerald-300" aria-hidden="true" />
              ) : (
                <ShieldOff className="w-4 h-4 text-white/50" aria-hidden="true" />
              )}
              Shield: {shieldEnabled ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              onClick={handleFinishEpisode}
              className={`min-h-[42px] px-4 rounded-full text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                currentEpWatched
                  ? 'bg-white/15 text-emerald-300'
                  : 'hover:bg-white/15 text-white'
              }`}
            >
              <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              {currentEpWatched ? 'Watched' : 'Mark watched'}
            </button>

            <button
              type="button"
              onClick={onOpenFullControls}
              className="min-h-[42px] px-4 rounded-full hover:bg-white/15 text-sm font-medium text-white/85 hover:text-white flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              Full controls
            </button>
          </div>
        </div>
      </div>

      {/* Shared Room Sync Countdown */}
      {syncRemainingSec !== null && (
        <div className="absolute inset-0 z-40 bg-black/80 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <p className="text-sm font-semibold text-white/75">Shared room sync timer</p>
          <div className="font-mono text-8xl font-bold text-white tabular-nums">
            {syncRemainingSec === 0 ? 'PLAY' : syncRemainingSec}
          </div>
          <p className="text-base text-white/85">
            {syncRemainingSec === 0 ? 'Press play together now!' : 'Get ready to hit play together.'}
          </p>
          <button
            type="button"
            onClick={onCancelSyncTimer}
            className="min-h-[48px] px-6 rounded-full bg-white text-black text-sm font-semibold cursor-pointer"
          >
            Dismiss timer
          </button>
        </div>
      )}

      {/* Slow Host Fallback Banner */}
      {stalled && !loadedOnce && resolved.url && (
        <div
          onPointerEnter={chromeEnter}
          onPointerLeave={chromeLeave}
          className="absolute bottom-24 right-6 z-30 max-w-sm bg-[#121215]/95 border border-white/15 rounded-2xl p-5 space-y-3 shadow-2xl"
        >
          <p className="text-base font-bold text-white">Taking a while to load</p>
          <p className="text-sm text-white/70">
            Try another sandboxed server — pop-up shield stays on automatically.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {nextSource && (
              <button
                type="button"
                onClick={handleNextSource}
                className="min-h-[44px] px-4 rounded-full bg-white hover:bg-white/85 text-black font-semibold text-sm flex items-center gap-2 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
                Try {nextSource.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => setStalled(false)}
              className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/20 text-sm text-white cursor-pointer"
            >
              Keep waiting
            </button>
          </div>
        </div>
      )}

      {/* Netflix-Style Auto-Next Episode Card */}
      {autoNextRemaining !== null && (
        <div
          onPointerEnter={chromeEnter}
          onPointerLeave={chromeLeave}
          className="absolute bottom-24 right-6 z-30 bg-[#121215]/95 border border-white/15 rounded-2xl p-5 flex items-center gap-4 shadow-2xl"
        >
          <div>
            <p className="text-xs text-white/65">Up next</p>
            <p className="text-base font-bold text-white tabular-nums">
              Episode {episode + 1} in {autoNextRemaining}s
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setAutoNextRemaining(null);
              setEpisode((ep) => ep + 1);
            }}
            className="min-h-[44px] px-5 rounded-full bg-white hover:bg-white/85 text-black font-semibold text-sm cursor-pointer"
          >
            Play now
          </button>
          <button
            type="button"
            onClick={() => setAutoNextRemaining(null)}
            aria-label="Cancel auto-next"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
