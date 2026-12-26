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
import { playFocusCue } from '../utils/audioCues';
import type { MediaItem, Profile, ProfileItemState, Room, SourceSettings } from '../types';

const QUICK_MOODS = ['Loved it', 'Mind-blown', 'Cozy', 'Thrilled', 'Moved', 'Meh'];
const IDLE_HIDE_MS = 7000;
const ROW_ORDER = ['top', 'servermenu', 'seasons', 'episodes', 'moods', 'fallback', 'autonext', 'bottom'] as const;
const FOCUS_RING =
  'focus:outline-none focus:ring-[3px] focus:ring-cyan-400 focus:ring-offset-2 focus:ring-offset-black focus:scale-[1.06]';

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

function getRowButtons(root: HTMLElement | null, row: string): HTMLButtonElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLButtonElement>(`button[data-tv-row="${row}"]:not([disabled])`)).filter(
    (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && window.getComputedStyle(el).visibility !== 'hidden';
    }
  );
}

function focusClosestInRow(
  root: HTMLElement | null,
  row: string,
  targetCenterX: number,
  audioCuesEnabled: boolean
): boolean {
  const btns = getRowButtons(root, row);
  if (btns.length === 0) return false;
  let best = btns[0];
  let bestDist = Infinity;
  for (const b of btns) {
    const r = b.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const dist = Math.abs(cx - targetCenterX);
    if (dist < bestDist) {
      bestDist = dist;
      best = b;
    }
  }
  best.focus({ preventScroll: true });
  best.scrollIntoView({ inline: 'center', block: 'nearest' });
  playFocusCue('tick', audioCuesEnabled);
  return true;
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
  const lastRemoteDirRef = useRef<number>(0);
  const lastGamepadBtnRef = useRef<Record<string, boolean>>({});
  const controlsVisibleRef = useRef(true);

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

  controlsVisibleRef.current = controlsVisible;

  const sandboxSources = useMemo(() => getSandboxSources(sourceSettings), [sourceSettings]);

  const [sourceId, setSourceId] = useState(() =>
    pickBestSandboxSourceId(item, sourceSettings, itemState?.lastSourceId)
  );

  const activeSource = sandboxSources.find((s) => s.id === sourceId) || sandboxSources[0];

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

  const focusPrimaryControl = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;
    const activeSrcBtn = root.querySelector<HTMLButtonElement>('button[data-tv-active-source="true"]');
    const target =
      activeSrcBtn && activeSrcBtn.getBoundingClientRect().width > 0
        ? activeSrcBtn
        : getRowButtons(root, 'bottom')[0] || getRowButtons(root, 'top')[0];
    if (target) {
      target.focus({ preventScroll: true });
    }
  }, []);

  const revealControls = useCallback(
    (shouldFocusIfHidden = false) => {
      const wasHidden = !controlsVisibleRef.current;
      setControlsVisible(true);
      scheduleHide();
      if (wasHidden && shouldFocusIfHidden) {
        window.setTimeout(() => focusPrimaryControl(), 20);
      }
    },
    [scheduleHide, focusPrimaryControl]
  );

  // Move focus cleanly across explicit TV player rows (zero cursor needed)
  const moveRemoteFocus = useCallback(
    (dir: 'left' | 'right' | 'up' | 'down') => {
      const root = containerRef.current;
      if (!root) return;

      if (!controlsVisibleRef.current) {
        revealControls(true);
        return;
      }
      scheduleHide();

      const active = document.activeElement as HTMLElement | null;
      const currentRow =
        active && root.contains(active) && active.dataset.tvRow ? active.dataset.tvRow : null;

      if (!active || !currentRow) {
        focusPrimaryControl();
        playFocusCue('tick', profile.audioCuesEnabled);
        return;
      }

      if (dir === 'left' || dir === 'right') {
        const btns = getRowButtons(root, currentRow);
        if (btns.length === 0) return;
        const idx = btns.indexOf(active as HTMLButtonElement);
        const nextIdx =
          idx === -1
            ? 0
            : dir === 'right'
              ? Math.min(btns.length - 1, idx + 1)
              : Math.max(0, idx - 1);
        const nextBtn = btns[nextIdx];
        nextBtn.focus({ preventScroll: true });
        nextBtn.scrollIntoView({ inline: 'center', block: 'nearest' });
        if (nextIdx !== idx) playFocusCue('tick', profile.audioCuesEnabled);
        return;
      }

      // Vertical jump to adjacent populated row, picking closest horizontal button
      const availableRows = ROW_ORDER.filter((r) => getRowButtons(root, r).length > 0);
      const rIdx = availableRows.indexOf(currentRow as (typeof ROW_ORDER)[number]);
      if (rIdx === -1) {
        focusPrimaryControl();
        return;
      }
      const nextRIdx =
        dir === 'down'
          ? Math.min(availableRows.length - 1, rIdx + 1)
          : Math.max(0, rIdx - 1);
      if (nextRIdx === rIdx) return;

      const activeRect = active.getBoundingClientRect();
      const centerX = activeRect.left + activeRect.width / 2;
      focusClosestInRow(root, availableRows[nextRIdx], centerX, profile.audioCuesEnabled);
    },
    [revealControls, scheduleHide, focusPrimaryControl, profile.audioCuesEnabled]
  );

  // Auto-focus primary button when player opens
  useEffect(() => {
    const t = window.setTimeout(() => focusPrimaryControl(), 60);
    return () => window.clearTimeout(t);
  }, [focusPrimaryControl]);

  // Auto-focus active episode when Episodes drawer opens
  useEffect(() => {
    if (!showEpisodePicker) return;
    const t = window.setTimeout(() => {
      const root = containerRef.current;
      if (!root) return;
      const activeEp =
        root.querySelector<HTMLButtonElement>('button[data-tv-active-ep="true"]') ||
        getRowButtons(root, 'episodes')[0];
      if (activeEp) {
        activeEp.focus({ preventScroll: true });
        activeEp.scrollIntoView({ inline: 'center', block: 'nearest' });
      }
    }, 40);
    return () => window.clearTimeout(t);
  }, [showEpisodePicker]);

  // Auto-focus first mood button when Mood check-in opens
  useEffect(() => {
    if (!showMoodCheck) return;
    const t = window.setTimeout(() => {
      const first = getRowButtons(containerRef.current, 'moods')[0];
      first?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(t);
  }, [showMoodCheck]);

  // Auto-focus active server when mobile Server drawer opens
  useEffect(() => {
    if (!showServerMenu) return;
    const t = window.setTimeout(() => {
      const first = getRowButtons(containerRef.current, 'servermenu')[0];
      first?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(t);
  }, [showServerMenu]);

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

  const handleNextSource = useCallback(() => {
    const nextId = getNextSandboxSourceId(activeSource?.id || '', sourceSettings);
    if (nextId) {
      setSourceId(nextId);
      setReloadNonce((n) => n + 1);
    }
    revealControls(false);
  }, [activeSource?.id, sourceSettings, revealControls]);

  const handleStepEpisode = useCallback(
    (delta: -1 | 1) => {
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
      revealControls(false);
    },
    [isMovie, episode, season, revealControls]
  );

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (el.requestFullscreen) {
      void el.requestFullscreen();
    }
    revealControls(false);
  }, [revealControls]);

  const handleFinishEpisode = useCallback(() => {
    onMarkEpisodeComplete(item, season, episode);
    setShowMoodCheck(true);
    setShowEpisodePicker(false);
    setShowServerMenu(false);
    if (!isMovie && profile.autoNextEnabled) {
      setAutoNextRemaining(10);
    }
  }, [onMarkEpisodeComplete, item, season, episode, isMovie, profile.autoNextEnabled]);

  const handleBackAction = useCallback(() => {
    if (showEpisodePicker) {
      setShowEpisodePicker(false);
      window.setTimeout(() => {
        containerRef.current?.querySelector<HTMLButtonElement>('button[data-tv-episodes-btn="true"]')?.focus();
      }, 30);
    } else if (showServerMenu) {
      setShowServerMenu(false);
      window.setTimeout(() => focusPrimaryControl(), 30);
    } else if (showMoodCheck) {
      setShowMoodCheck(false);
      window.setTimeout(() => focusPrimaryControl(), 30);
    } else {
      onClose();
    }
  }, [showEpisodePicker, showServerMenu, showMoodCheck, focusPrimaryControl, onClose]);

  // Keyboard & LG Magic Remote arrow/OK/Back navigation (capture phase so focus stays trapped cleanly in player controls)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const lower = e.key.toLowerCase();
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        moveRemoteFocus('left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        moveRemoteFocus('right');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        moveRemoteFocus('up');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        moveRemoteFocus('down');
      } else if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        handleBackAction();
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (!controlsVisibleRef.current) {
          e.preventDefault();
          revealControls(true);
        } else if (document.activeElement && containerRef.current?.contains(document.activeElement)) {
          // Let native button click handle Enter/Space when a button already has focus
          scheduleHide();
        } else {
          e.preventDefault();
          focusPrimaryControl();
        }
      } else if (lower === 'n') {
        handleNextSource();
      } else if (lower === 'r') {
        setReloadNonce((n) => n + 1);
        revealControls(false);
      } else if (lower === 'f') {
        toggleFullscreen();
      } else if (lower === 's') {
        setShieldEnabled((v) => !v);
        revealControls(false);
      } else if (lower === 'e' && !isMovie) {
        setShowEpisodePicker((v) => !v);
        setShowMoodCheck(false);
        setShowServerMenu(false);
      } else if (e.key === '[' && !isMovie) {
        handleStepEpisode(-1);
      } else if (e.key === ']' && !isMovie) {
        handleStepEpisode(1);
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [
    moveRemoteFocus,
    handleBackAction,
    revealControls,
    scheduleHide,
    focusPrimaryControl,
    handleNextSource,
    toggleFullscreen,
    handleStepEpisode,
    isMovie,
  ]);

  // Dedicated Xbox Series S / Gamepad polling inside TvPlayer
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    let raf = 0;
    const tick = () => {
      const pad = navigator.getGamepads().find((p) => p && p.connected);
      if (pad) {
        const now = performance.now();
        const ax = pad.axes[0] || 0;
        const ay = pad.axes[1] || 0;
        const dir: 'up' | 'down' | 'left' | 'right' | null =
          pad.buttons[12]?.pressed || ay < -0.65
            ? 'up'
            : pad.buttons[13]?.pressed || ay > 0.65
              ? 'down'
              : pad.buttons[14]?.pressed || ax < -0.65
                ? 'left'
                : pad.buttons[15]?.pressed || ax > 0.65
                  ? 'right'
                  : null;

        if (dir && now - lastRemoteDirRef.current > 180) {
          lastRemoteDirRef.current = now;
          moveRemoteFocus(dir);
        }

        const prev = lastGamepadBtnRef.current;
        const press = (key: string, down: boolean, fn: () => void) => {
          if (down && !prev[key]) fn();
          prev[key] = down;
        };

        press('a', Boolean(pad.buttons[0]?.pressed), () => {
          if (!controlsVisibleRef.current) {
            revealControls(true);
            playFocusCue('tick', profile.audioCuesEnabled);
            return;
          }
          const active = document.activeElement as HTMLElement | null;
          if (active && containerRef.current?.contains(active) && active.tagName === 'BUTTON') {
            active.click();
            playFocusCue('select', profile.audioCuesEnabled);
          } else {
            focusPrimaryControl();
          }
        });

        press('b', Boolean(pad.buttons[1]?.pressed), () => {
          handleBackAction();
          playFocusCue('back', profile.audioCuesEnabled);
        });

        press('x', Boolean(pad.buttons[2]?.pressed), () => {
          handleNextSource();
          playFocusCue('select', profile.audioCuesEnabled);
        });

        press('y', Boolean(pad.buttons[3]?.pressed), () => {
          if (!isMovie) {
            setShowEpisodePicker((v) => !v);
            setShowMoodCheck(false);
            setShowServerMenu(false);
          } else if (controlsVisibleRef.current) {
            setControlsVisible(false);
          } else {
            revealControls(true);
          }
          playFocusCue('tick', profile.audioCuesEnabled);
        });

        press('lb', Boolean(pad.buttons[4]?.pressed), () => handleStepEpisode(-1));
        press('rb', Boolean(pad.buttons[5]?.pressed), () => handleStepEpisode(1));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [
    moveRemoteFocus,
    revealControls,
    focusPrimaryControl,
    handleBackAction,
    handleNextSource,
    handleStepEpisode,
    isMovie,
    profile.audioCuesEnabled,
  ]);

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
      onPointerMove={() => revealControls(false)}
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
            data-tv-row="top"
            onClick={onOpenFullControls}
            className={`min-h-[48px] px-6 rounded-full bg-white text-black font-semibold text-sm cursor-pointer ${FOCUS_RING}`}
          >
            Open full controls
          </button>
        </div>
      )}

      {/* Subtle Corner Wake Handles (always reachable with cursor OR press any remote arrow / OK) */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Back to NightReel"
        className={`absolute top-5 left-6 z-30 w-11 h-11 rounded-full bg-black/55 hover:bg-black/85 border border-white/15 hover:border-cyan-400 text-white flex items-center justify-center cursor-pointer transition-opacity duration-200 ${
          controlsVisible ? 'opacity-0 pointer-events-none' : 'opacity-50 hover:opacity-100'
        }`}
      >
        <ArrowLeft className="w-5 h-5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={() => revealControls(true)}
        aria-label="Show player controls"
        className={`absolute top-5 right-6 z-30 h-11 px-3.5 rounded-full bg-black/55 hover:bg-black/85 border border-white/15 hover:border-cyan-400 text-white/90 text-xs font-semibold flex items-center gap-2 cursor-pointer transition-opacity duration-200 ${
          controlsVisible ? 'opacity-0 pointer-events-none' : 'opacity-55 hover:opacity-100'
        }`}
      >
        <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
        Controls
      </button>

      {/* Top Netflix-Style Gradient Overlay */}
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
              data-tv-row="top"
              onClick={onClose}
              aria-label="Back"
              className={`w-12 h-12 rounded-full bg-black/50 hover:bg-white/15 text-white flex items-center justify-center shrink-0 cursor-pointer ${FOCUS_RING}`}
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
                <span className="hidden lg:inline text-white/45 ml-3">
                  Arrows / D-pad move · OK select · X server{!isMovie ? ' · Y episodes' : ''} · Esc / B back
                </span>
              </p>
            </div>
          </div>

          {/* Right: Sleek Minimal Action Pills */}
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto flex items-center gap-2 shrink-0"
          >
            <div
              className="hidden md:flex items-center rounded-full bg-black/55 border border-white/15 p-1 gap-1"
              role="group"
              aria-label="Sandboxed TV servers"
            >
              {sandboxSources.map((src) => {
                const active = activeSource?.id === src.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    data-tv-row="top"
                    data-tv-active-source={active ? 'true' : undefined}
                    onClick={() => {
                      setSourceId(src.id);
                      setReloadNonce((n) => n + 1);
                      revealControls(false);
                    }}
                    aria-pressed={active}
                    className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${FOCUS_RING} ${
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

            <button
              type="button"
              data-tv-row="top"
              onClick={() => {
                setShowServerMenu((v) => !v);
                setShowEpisodePicker(false);
                setShowMoodCheck(false);
              }}
              aria-expanded={showServerMenu}
              className={`md:hidden min-h-[44px] px-3.5 rounded-full bg-black/60 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer ${FOCUS_RING}`}
            >
              <Shield className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              {activeSource?.label}
            </button>

            <button
              type="button"
              data-tv-row="top"
              onClick={() => {
                setReloadNonce((n) => n + 1);
                revealControls(false);
              }}
              aria-label="Reload video"
              title="Reload video (R)"
              className={`w-11 h-11 rounded-full bg-black/50 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
            >
              <RotateCw className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-tv-row="top"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title="Fullscreen (F)"
              className={`w-11 h-11 rounded-full bg-black/50 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-5 h-5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              data-tv-row="top"
              onClick={() => {
                setShowEpisodePicker(false);
                setShowServerMenu(false);
                setShowMoodCheck(false);
                hoveringChromeRef.current = false;
                setControlsVisible(false);
              }}
              aria-label="Hide controls"
              title="Hide controls"
              className={`w-11 h-11 rounded-full bg-black/50 hover:bg-white/15 text-white/80 hover:text-white flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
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
              data-tv-row="top"
              onClick={() => {
                const pm = sandboxSources.find((s) => s.supportsImdb);
                if (pm) {
                  setSourceId(pm.id);
                  setReloadNonce((n) => n + 1);
                } else {
                  handleNextSource();
                }
              }}
              className={`px-3 py-1 rounded-full bg-amber-300 text-black font-semibold text-xs cursor-pointer ${FOCUS_RING}`}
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
                data-tv-row="servermenu"
                onClick={() => {
                  setSourceId(src.id);
                  setReloadNonce((n) => n + 1);
                  setShowServerMenu(false);
                }}
                className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 cursor-pointer ${FOCUS_RING} ${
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
                    data-tv-row="seasons"
                    onClick={() => {
                      setSeason(sNum);
                      setEpisode(1);
                    }}
                    className={`min-h-[40px] px-4 rounded-full text-sm font-semibold cursor-pointer ${FOCUS_RING} ${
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
                data-tv-row="seasons"
                onClick={handleBackAction}
                aria-label="Close episodes"
                className={`w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-stretch gap-2.5 overflow-x-auto py-2 px-2">
              {episodeNumbers.map((epNum) => {
                const watched = Boolean(itemState?.watchedEpisodes?.[`${season}-${epNum}`]);
                const active = episode === epNum;
                const epInfo = seasonEpisodes.find((e) => e.episode === epNum);
                return (
                  <button
                    key={epNum}
                    type="button"
                    data-tv-row="episodes"
                    data-tv-active-ep={active ? 'true' : undefined}
                    onClick={() => {
                      setEpisode(epNum);
                      setShowEpisodePicker(false);
                      window.setTimeout(() => {
                        containerRef.current?.querySelector<HTMLButtonElement>('button[data-tv-episodes-btn="true"]')?.focus();
                      }, 30);
                    }}
                    className={`min-h-[56px] px-4 rounded-xl text-left flex flex-col justify-center shrink-0 cursor-pointer border ${FOCUS_RING} ${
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
            <p className="text-sm font-semibold text-white">How was {item.title}?</p>
            <div className="flex flex-wrap items-center gap-2">
              {QUICK_MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  data-tv-row="moods"
                  onClick={() => {
                    onSaveMoodCheckIn(item, m, m === 'Loved it' ? 9 : m === 'Meh' ? 5 : undefined);
                    setShowMoodCheck(false);
                    window.setTimeout(() => focusPrimaryControl(), 30);
                  }}
                  className={`min-h-[40px] px-4 rounded-full bg-white/10 hover:bg-white hover:text-black text-sm font-medium text-white cursor-pointer ${FOCUS_RING}`}
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                data-tv-row="moods"
                onClick={handleBackAction}
                className={`min-h-[40px] px-3 rounded-full text-sm text-white/60 hover:text-white cursor-pointer ${FOCUS_RING}`}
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
                data-tv-row="bottom"
                onClick={() => handleStepEpisode(-1)}
                disabled={season === 1 && episode === 1}
                className={`min-h-[42px] px-4 rounded-full hover:bg-white/15 disabled:opacity-35 disabled:pointer-events-none text-sm font-semibold text-white flex items-center gap-1.5 cursor-pointer ${FOCUS_RING}`}
              >
                <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                Prev
              </button>

              <button
                type="button"
                data-tv-row="bottom"
                data-tv-episodes-btn="true"
                onClick={() => {
                  setShowEpisodePicker((v) => !v);
                  setShowMoodCheck(false);
                  setShowServerMenu(false);
                }}
                aria-expanded={showEpisodePicker}
                className={`min-h-[42px] px-4 rounded-full text-sm font-semibold flex items-center gap-2 cursor-pointer ${FOCUS_RING} ${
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
                data-tv-row="bottom"
                onClick={() => handleStepEpisode(1)}
                className={`min-h-[42px] px-4 rounded-full bg-white hover:bg-white/85 text-black text-sm font-semibold flex items-center gap-1.5 cursor-pointer ${FOCUS_RING}`}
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
              data-tv-row="bottom"
              onClick={() => {
                setShieldEnabled((v) => !v);
                revealControls(false);
              }}
              aria-pressed={shieldEnabled}
              className={`min-h-[42px] px-4 rounded-full text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer ${FOCUS_RING} ${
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
              data-tv-row="bottom"
              onClick={handleFinishEpisode}
              className={`min-h-[42px] px-4 rounded-full text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer ${FOCUS_RING} ${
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
              data-tv-row="bottom"
              onClick={onOpenFullControls}
              className={`min-h-[42px] px-4 rounded-full hover:bg-white/15 text-sm font-medium text-white/85 hover:text-white flex items-center gap-2 whitespace-nowrap cursor-pointer ${FOCUS_RING}`}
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
            className={`min-h-[48px] px-6 rounded-full bg-white text-black text-sm font-semibold cursor-pointer ${FOCUS_RING}`}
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
                data-tv-row="fallback"
                onClick={handleNextSource}
                className={`min-h-[44px] px-4 rounded-full bg-white hover:bg-white/85 text-black font-semibold text-sm flex items-center gap-2 cursor-pointer ${FOCUS_RING}`}
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
                Try {nextSource.label}
              </button>
            )}
            <button
              type="button"
              data-tv-row="fallback"
              onClick={() => setStalled(false)}
              className={`min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/20 text-sm text-white cursor-pointer ${FOCUS_RING}`}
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
            data-tv-row="autonext"
            onClick={() => {
              setAutoNextRemaining(null);
              setEpisode((ep) => ep + 1);
            }}
            className={`min-h-[44px] px-5 rounded-full bg-white hover:bg-white/85 text-black font-semibold text-sm cursor-pointer ${FOCUS_RING}`}
          >
            Play now
          </button>
          <button
            type="button"
            data-tv-row="autonext"
            onClick={() => setAutoNextRemaining(null)}
            aria-label="Cancel auto-next"
            className={`w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
