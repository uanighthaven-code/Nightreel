import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Server,
  Settings,
  Shield,
  ShieldOff,
  SkipForward,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  POPUP_SHIELD_SANDBOX,
  buildSourceUrl,
  getSandboxSources,
  pickBestSandboxSourceId,
} from '../utils/sources';
import { formatTimestamp } from '../utils/stats';
import { playFocusCue } from '../utils/audioCues';
import type { MediaItem, Profile, ProfileItemState, Room, SourceSettings } from '../types';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const IDLE_HIDE_MS = 5500;
const SEEK_STEP_SEC = 10;
const SEEK_FAST_STEP_SEC = 30;
const SEEK_SKIP_STEP_SEC = 60;
const SKIP_INTRO_SEC = 85;
const QUICK_MOODS = ['Loved it', 'Mind-blown', 'Cozy', 'Thrilled', 'Moved', 'Meh'];
const ROW_ORDER = ['top', 'servers', 'quality', 'seasons', 'episodes', 'moods', 'resume', 'skip', 'autonext', 'timeline', 'transport'] as const;
const FOCUS_RING =
  'focus:outline-none focus:ring-[3px] focus:ring-cyan-400 focus:ring-offset-2 focus:ring-offset-black focus:scale-[1.06]';

interface RemotePlayerProps {
  item: MediaItem;
  initialSeason: number;
  initialEpisode: number;
  profile: Profile;
  room: Room | null;
  itemState?: ProfileItemState;
  sourceSettings: SourceSettings;
  onClose: () => void;
  onSwitchMultiServer: () => void;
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

function getRowItems(root: HTMLElement | null, row: string): HTMLElement[] {
  if (!root) return [];
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      `[data-rp-row="${row}"]:not([disabled]):not([aria-disabled="true"])`
    )
  ).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && window.getComputedStyle(el).visibility !== 'hidden';
  });
}

function focusClosestInRow(
  root: HTMLElement | null,
  row: string,
  targetCenterX: number,
  audioCuesEnabled: boolean
): boolean {
  const items = getRowItems(root, row);
  if (items.length === 0) return false;
  let best = items[0];
  let bestDist = Infinity;
  for (const el of items) {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const dist = Math.abs(cx - targetCenterX);
    if (dist < bestDist) {
      bestDist = dist;
      best = el;
    }
  }
  best.focus({ preventScroll: true });
  best.scrollIntoView({ inline: 'center', block: 'nearest' });
  playFocusCue('tick', audioCuesEnabled);
  return true;
}

export function RemotePlayer({
  item,
  initialSeason,
  initialEpisode,
  profile,
  room,
  itemState,
  sourceSettings,
  onClose,
  onSwitchMultiServer,
  onOpenFullControls,
  onRecordPlayback,
  onMarkEpisodeComplete,
  onSaveMoodCheckIn,
  onCancelSyncTimer,
}: RemotePlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const idleTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const hoveringChromeRef = useRef(false);
  const lastRemoteDirRef = useRef<number>(0);
  const lastGamepadBtnRef = useRef<Record<string, boolean>>({});
  const lastSavedTimeRef = useRef<number>(0);
  const lastSeekRef = useRef<{ ts: number; dir: -1 | 1; streak: number }>({ ts: 0, dir: 1, streak: 0 });

  const [season, setSeason] = useState(initialSeason);
  const [episode, setEpisode] = useState(initialEpisode);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [shieldEnabled, setShieldEnabled] = useState(true);
  const [pointerPassThrough, setPointerPassThrough] = useState(false);

  // Live playback state driven by VidPrime's bidirectional postMessage API
  const [remoteReady, setRemoteReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [stalled, setStalled] = useState(false);
  const [timelineFocused, setTimelineFocused] = useState(false);

  const sandboxSources = useMemo(() => getSandboxSources(sourceSettings), [sourceSettings]);
  const [activeSourceId, setActiveSourceId] = useState<string>(() =>
    pickBestSandboxSourceId(item, sourceSettings, itemState?.lastSourceId)
  );
  const [showServerPicker, setShowServerPicker] = useState(false);
  const [showQualityPicker, setShowQualityPicker] = useState(false);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [showEpisodePicker, setShowEpisodePicker] = useState(false);
  const [showMoodCheck, setShowMoodCheck] = useState(false);
  const [hudFlash, setHudFlash] = useState<{
    label: string;
    icon: 'play' | 'pause' | 'back' | 'fwd' | 'mute' | 'unmute' | 'vol' | 'speed';
  } | null>(null);
  const [autoNextRemaining, setAutoNextRemaining] = useState<number | null>(null);
  const [syncRemainingSec, setSyncRemainingSec] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dismissedResumeKey, setDismissedResumeKey] = useState<string | null>(null);

  const isPlayingRef = useRef(isPlaying);
  const currentTimeRef = useRef(currentTime);
  const durationRef = useRef(duration);
  const controlsVisibleRef = useRef(controlsVisible);
  isPlayingRef.current = isPlaying;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;
  controlsVisibleRef.current = controlsVisible;

  const activeSource = useMemo(
    () => sandboxSources.find((s) => s.id === activeSourceId) || sandboxSources[0],
    [sandboxSources, activeSourceId]
  );

  const resolved = useMemo(() => {
    if (!activeSource) return { url: '', warning: 'No playback server available.' };
    const base = buildSourceUrl(activeSource, item, season, episode, sourceSettings.proxyPrefix);
    if (!base.url || activeSource.id !== 'vidprime') return base;
    const sep = base.url.includes('?') ? '&' : '?';
    return { ...base, url: `${base.url}${sep}theme=22d3ee` };
  }, [activeSource, item, season, episode, sourceSettings.proxyPrefix]);

  const isMovie = item.type === 'movie';
  const epKey = `${season}-${episode}`;
  const currentEpWatched = Boolean(itemState?.watchedEpisodes?.[epKey]);
  const savedBookmarkSec = itemState?.episodeNotes?.[epKey]?.timestampSec || 0;
  const showResumeOffer =
    remoteReady &&
    savedBookmarkSec > 15 &&
    currentTime < 10 &&
    dismissedResumeKey !== epKey &&
    (duration === 0 || savedBookmarkSec < duration - 20);

  const maxSeasons = Math.max(
    1,
    Math.min(30, item.totalSeasons || (item.episodes?.reduce((m, e) => Math.max(m, e.season), 1) ?? 1))
  );
  const seasonEpisodes = useMemo(() => {
    if (!item.episodes || item.episodes.length === 0) return [];
    return item.episodes.filter((ep) => ep.season === season).sort((a, b) => a.episode - b.episode);
  }, [item.episodes, season]);
  const currentEpMeta = seasonEpisodes.find((e) => e.episode === episode);

  const episodeNumbers = useMemo(() => {
    if (seasonEpisodes.length > 0) return seasonEpisodes.map((e) => e.episode);
    const totalHint =
      maxSeasons === 1 && (item.totalEpisodes || itemState?.totalEpisodes)
        ? Math.min(60, Math.max(episode + 4, item.totalEpisodes || itemState?.totalEpisodes || 12))
        : Math.max(24, episode + 6);
    return Array.from({ length: totalHint }, (_, i) => i + 1);
  }, [seasonEpisodes, maxSeasons, item.totalEpisodes, itemState?.totalEpisodes, episode]);

  const overlayLockedOpen =
    showEpisodePicker || showServerPicker || showQualityPicker || showMoodCheck || !isPlaying || pointerPassThrough;

  const sendCommand = useCallback((payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(payload, '*');
    } catch {
      // Ignore cross-origin transient failures
    }
  }, []);

  const flashHud = useCallback(
    (label: string, icon: 'play' | 'pause' | 'back' | 'fwd' | 'mute' | 'unmute' | 'vol' | 'speed') => {
      setHudFlash({ label, icon });
      if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = window.setTimeout(() => setHudFlash(null), 750);
    },
    []
  );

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

  const focusPlayButton = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;
    const playBtn = root.querySelector<HTMLElement>('[data-rp-primary="true"]');
    if (playBtn && playBtn.getBoundingClientRect().width > 0) {
      playBtn.focus({ preventScroll: true });
    } else {
      getRowItems(root, 'transport')[0]?.focus({ preventScroll: true });
    }
  }, []);

  const revealControls = useCallback(
    (shouldFocusIfHidden = false) => {
      const wasHidden = !controlsVisibleRef.current;
      setControlsVisible(true);
      scheduleHide();
      if (wasHidden && shouldFocusIfHidden) {
        window.setTimeout(() => focusPlayButton(), 20);
      }
    },
    [scheduleHide, focusPlayButton]
  );

  // Playback command actions
  const handleTogglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      sendCommand({ action: 'pause' });
      setIsPlaying(false);
      flashHud('Paused', 'pause');
      setControlsVisible(true);
      if (currentTimeRef.current > 5) {
        onRecordPlayback(item, season, episode, activeSource?.id || activeSourceId, Math.floor(currentTimeRef.current));
        lastSavedTimeRef.current = currentTimeRef.current;
      }
    } else {
      sendCommand({ action: 'play' });
      setIsPlaying(true);
      flashHud('Playing', 'play');
      scheduleHide();
    }
    playFocusCue('select', profile.audioCuesEnabled);
  }, [sendCommand, flashHud, onRecordPlayback, item, season, episode, activeSource?.id, activeSourceId, scheduleHide, profile.audioCuesEnabled]);

  const handleSeekBy = useCallback(
    (deltaSec: number, accelerated = false) => {
      let step = deltaSec;
      if (accelerated) {
        const dir: -1 | 1 = deltaSec < 0 ? -1 : 1;
        const now = performance.now();
        const prev = lastSeekRef.current;
        const streak = prev.dir === dir && now - prev.ts < 650 ? prev.streak + 1 : 1;
        lastSeekRef.current = { ts: now, dir, streak };
        if (streak >= 5) step = dir * SEEK_SKIP_STEP_SEC;
        else if (streak >= 2) step = dir * SEEK_FAST_STEP_SEC;
      }
      const dur = durationRef.current;
      const base = currentTimeRef.current;
      const next = Math.max(0, dur > 0 ? Math.min(dur, base + step) : base + step);
      setCurrentTime(next);
      sendCommand({ action: 'seek', time: next });
      flashHud(step < 0 ? `${step}s` : `+${step}s`, step < 0 ? 'back' : 'fwd');
      revealControls(false);
      playFocusCue('tick', profile.audioCuesEnabled);
    },
    [sendCommand, flashHud, revealControls, profile.audioCuesEnabled]
  );

  const handleSeekTo = useCallback(
    (timeSec: number) => {
      const dur = durationRef.current;
      const clamped = Math.max(0, dur > 0 ? Math.min(dur, timeSec) : timeSec);
      setCurrentTime(clamped);
      sendCommand({ action: 'seek', time: clamped });
      revealControls(false);
    },
    [sendCommand, revealControls]
  );

  const handleToggleMute = useCallback(() => {
    const next = !isMuted;
    setIsMuted(next);
    sendCommand({ action: next ? 'mute' : 'unmute' });
    flashHud(next ? 'Muted' : 'Sound on', next ? 'mute' : 'unmute');
    revealControls(false);
  }, [isMuted, sendCommand, flashHud, revealControls]);

  const handleAdjustVolume = useCallback(
    (delta: number) => {
      const base = isMuted && delta > 0 ? 0 : volume;
      const next = Math.round(Math.min(1, Math.max(0, base + delta)) * 100) / 100;
      setVolume(next);
      if (next === 0) {
        setIsMuted(true);
        sendCommand({ action: 'mute' });
      } else {
        setIsMuted(false);
        sendCommand({ action: 'unmute' });
      }
      sendCommand({ action: 'setVolume', volume: next });
      flashHud(`${Math.round(next * 100)}%`, next === 0 ? 'mute' : 'vol');
      revealControls(false);
      playFocusCue('tick', profile.audioCuesEnabled);
    },
    [volume, isMuted, sendCommand, flashHud, revealControls, profile.audioCuesEnabled]
  );

  const handleReloadStream = useCallback(() => {
    setReloadNonce((n) => n + 1);
    flashHud('Reloading', 'speed');
    revealControls(false);
  }, [flashHud, revealControls]);

  const handleCycleSpeed = useCallback(() => {
    const idx = SPEED_OPTIONS.indexOf(speed);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setSpeed(next);
    sendCommand({ action: 'setSpeed', rate: next });
    flashHud(`${next}×`, 'speed');
    revealControls(false);
  }, [speed, sendCommand, flashHud, revealControls]);

  const handleSelectServer = useCallback(
    (sourceId: string) => {
      const target = sandboxSources.find((s) => s.id === sourceId);
      if (!target) return;
      setActiveSourceId(sourceId);
      setShowServerPicker(false);
      flashHud(target.label, 'speed');
      onRecordPlayback(item, season, episode, sourceId);
      window.setTimeout(() => focusPlayButton(), 40);
      playFocusCue('select', profile.audioCuesEnabled);
    },
    [sandboxSources, flashHud, onRecordPlayback, item, season, episode, focusPlayButton, profile.audioCuesEnabled]
  );

  const handleCycleServer = useCallback(() => {
    const idx = sandboxSources.findIndex((s) => s.id === activeSourceId);
    const next = sandboxSources[(idx + 1) % sandboxSources.length];
    if (next) handleSelectServer(next.id);
  }, [sandboxSources, activeSourceId, handleSelectServer]);

  const handleSetSpeed = useCallback(
    (rate: number) => {
      setSpeed(rate);
      sendCommand({ action: 'setSpeed', rate });
      flashHud(`${rate}×`, 'speed');
      revealControls(false);
      playFocusCue('select', profile.audioCuesEnabled);
    },
    [sendCommand, flashHud, revealControls, profile.audioCuesEnabled]
  );

  const handleOpenHostQualityMenu = useCallback(() => {
    setShowQualityPicker(false);
    setShowServerPicker(false);
    setShowEpisodePicker(false);
    setPointerPassThrough(true);
    playFocusCue('select', profile.audioCuesEnabled);
  }, [profile.audioCuesEnabled]);

  const handleStepEpisode = useCallback(
    (delta: -1 | 1) => {
      if (isMovie) return;
      if (delta === -1) {
        if (episode > 1) setEpisode((e) => e - 1);
        else if (season > 1) {
          setSeason((s) => s - 1);
          setEpisode(1);
        }
      } else {
        setEpisode((e) => e + 1);
      }
      setAutoNextRemaining(null);
      setShowMoodCheck(false);
      revealControls(false);
    },
    [isMovie, episode, season, revealControls]
  );

  const handleFinishEpisode = useCallback(() => {
    onMarkEpisodeComplete(item, season, episode);
    setShowMoodCheck(true);
    setShowEpisodePicker(false);
    if (!isMovie && profile.autoNextEnabled) {
      setAutoNextRemaining(10);
    }
  }, [onMarkEpisodeComplete, item, season, episode, isMovie, profile.autoNextEnabled]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (el.requestFullscreen) void el.requestFullscreen();
    revealControls(false);
  }, [revealControls]);

  const handleBackAction = useCallback(() => {
    if (showServerPicker) {
      setShowServerPicker(false);
      window.setTimeout(() => {
        containerRef.current?.querySelector<HTMLElement>('[data-rp-server-btn="true"]')?.focus();
      }, 30);
    } else if (showQualityPicker) {
      setShowQualityPicker(false);
      window.setTimeout(() => {
        containerRef.current?.querySelector<HTMLElement>('[data-rp-quality-btn="true"]')?.focus();
      }, 30);
    } else if (showEpisodePicker) {
      setShowEpisodePicker(false);
      window.setTimeout(() => {
        containerRef.current?.querySelector<HTMLElement>('[data-rp-episodes-btn="true"]')?.focus();
      }, 30);
    } else if (showMoodCheck) {
      setShowMoodCheck(false);
      window.setTimeout(() => focusPlayButton(), 30);
    } else if (pointerPassThrough) {
      setPointerPassThrough(false);
      window.setTimeout(() => focusPlayButton(), 30);
    } else {
      if (currentTimeRef.current > 5) {
        onRecordPlayback(item, season, episode, activeSourceId, Math.floor(currentTimeRef.current));
      }
      onClose();
    }
  }, [
    showServerPicker,
    showQualityPicker,
    showEpisodePicker,
    showMoodCheck,
    pointerPassThrough,
    focusPlayButton,
    onRecordPlayback,
    item,
    season,
    episode,
    activeSourceId,
    onClose,
  ]);

  // Listen for live VidPrime player events
  useEffect(() => {
    const ALLOWED_PLAYER_HOSTS = ['vidprime.top', 'cinesrc.st', 'vidsrc.pm'];
    const isTrustedPlayerOrigin = (origin: string) => {
      try {
        const host = new URL(origin).hostname.toLowerCase();
        return ALLOWED_PLAYER_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
      } catch {
        return false;
      }
    };
    const onMessage = (e: MessageEvent) => {
      if (!isTrustedPlayerOrigin(e.origin)) return;
      const data = e.data;
      if (!data || data.source !== 'vidprime-player') return;

      setRemoteReady(true);
      setStalled(false);

      if (typeof data.duration === 'number' && data.duration > 0) {
        setDuration(data.duration);
      }
      if (typeof data.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        setCurrentTime(data.currentTime);
      }

      const resolvedSourceId = activeSource?.id || activeSourceId;
      if (data.event === 'playerstatus') {
        if (typeof data.paused === 'boolean') setIsPlaying(!data.paused);
      } else if (data.event === 'play') {
        setIsPlaying(true);
      } else if (data.event === 'pause') {
        setIsPlaying(false);
        if (typeof data.currentTime === 'number' && data.currentTime > 5) {
          onRecordPlayback(item, season, episode, resolvedSourceId, Math.floor(data.currentTime));
          lastSavedTimeRef.current = data.currentTime;
        }
      } else if (data.event === 'timeupdate') {
        if (
          typeof data.currentTime === 'number' &&
          data.currentTime > 10 &&
          Math.abs(data.currentTime - lastSavedTimeRef.current) >= 25
        ) {
          onRecordPlayback(item, season, episode, resolvedSourceId, Math.floor(data.currentTime));
          lastSavedTimeRef.current = data.currentTime;
        }
      } else if (data.event === 'ended') {
        setIsPlaying(false);
        handleFinishEpisode();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [item, season, episode, activeSource?.id, activeSourceId, onRecordPlayback, handleFinishEpisode]);

  // Reset state on episode/reload change & poll status once iframe boots
  useEffect(() => {
    setRemoteReady(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setStalled(false);
    lastSavedTimeRef.current = 0;

    onRecordPlayback(item, season, episode, activeSourceId);

    const poll1 = window.setTimeout(() => sendCommand({ action: 'getStatus' }), 1500);
    const poll2 = window.setTimeout(() => sendCommand({ action: 'getStatus' }), 3500);
    const stallTimer = window.setTimeout(() => {
      setStalled((prev) => prev || true);
    }, 11000);

    return () => {
      window.clearTimeout(poll1);
      window.clearTimeout(poll2);
      window.clearTimeout(stallTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, season, episode, reloadNonce, shieldEnabled, resolved.url]);

  // Auto-hide timer management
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

  // Initial focus directly on big Play/Pause button
  useEffect(() => {
    const t = window.setTimeout(() => focusPlayButton(), 80);
    return () => window.clearTimeout(t);
  }, [focusPlayButton]);

  // Auto-focus active episode inside drawer
  useEffect(() => {
    if (!showEpisodePicker) return;
    const t = window.setTimeout(() => {
      const root = containerRef.current;
      const activeEp =
        root?.querySelector<HTMLElement>('[data-rp-active-ep="true"]') ||
        getRowItems(root, 'episodes')[0];
      if (activeEp) {
        activeEp.focus({ preventScroll: true });
        activeEp.scrollIntoView({ inline: 'center', block: 'nearest' });
      }
    }, 40);
    return () => window.clearTimeout(t);
  }, [showEpisodePicker]);

  // Auto-focus first mood pill
  useEffect(() => {
    if (!showMoodCheck) return;
    const t = window.setTimeout(() => {
      getRowItems(containerRef.current, 'moods')[0]?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(t);
  }, [showMoodCheck]);

  // Auto-focus active server button inside server drawer
  useEffect(() => {
    if (!showServerPicker) return;
    const t = window.setTimeout(() => {
      const root = containerRef.current;
      const activeBtn =
        root?.querySelector<HTMLElement>('[data-rp-active-server="true"]') ||
        getRowItems(root, 'servers')[0];
      activeBtn?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(t);
  }, [showServerPicker]);

  // Auto-focus active quality preset inside quality drawer
  useEffect(() => {
    if (!showQualityPicker) return;
    const t = window.setTimeout(() => {
      const root = containerRef.current;
      const activeBtn =
        root?.querySelector<HTMLElement>('[data-rp-active-quality="true"]') ||
        getRowItems(root, 'quality')[0];
      activeBtn?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(t);
  }, [showQualityPicker]);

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

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Deterministic D-pad / row navigation
  const moveRemoteFocus = useCallback(
    (dir: 'left' | 'right' | 'up' | 'down') => {
      const root = containerRef.current;
      if (!root) return;

      // When controls are hidden during playback, Left/Right seek directly like Netflix!
      if (!controlsVisibleRef.current) {
        if (dir === 'left') {
          handleSeekBy(-SEEK_STEP_SEC, true);
          return;
        }
        if (dir === 'right') {
          handleSeekBy(SEEK_STEP_SEC, true);
          return;
        }
        revealControls(true);
        return;
      }

      scheduleHide();

      const active = document.activeElement as HTMLElement | null;
      const currentRow =
        active && root.contains(active) && active.dataset.rpRow ? active.dataset.rpRow : null;

      if (!active || !currentRow) {
        focusPlayButton();
        playFocusCue('tick', profile.audioCuesEnabled);
        return;
      }

      // Timeline scrubber seeks directly with Left / Right (accelerating on rapid presses)!
      if (currentRow === 'timeline' && (dir === 'left' || dir === 'right')) {
        handleSeekBy(dir === 'left' ? -SEEK_STEP_SEC : SEEK_STEP_SEC, true);
        return;
      }

      if (dir === 'left' || dir === 'right') {
        const items = getRowItems(root, currentRow);
        if (items.length === 0) return;
        const idx = items.indexOf(active);
        const nextIdx =
          idx === -1 ? 0 : dir === 'right' ? Math.min(items.length - 1, idx + 1) : Math.max(0, idx - 1);
        const nextEl = items[nextIdx];
        nextEl.focus({ preventScroll: true });
        nextEl.scrollIntoView({ inline: 'center', block: 'nearest' });
        if (nextIdx !== idx) playFocusCue('tick', profile.audioCuesEnabled);
        return;
      }

      const availableRows = ROW_ORDER.filter((r) => getRowItems(root, r).length > 0);
      const rIdx = availableRows.indexOf(currentRow as (typeof ROW_ORDER)[number]);
      if (rIdx === -1) {
        focusPlayButton();
        return;
      }
      const nextRIdx =
        dir === 'down' ? Math.min(availableRows.length - 1, rIdx + 1) : Math.max(0, rIdx - 1);
      if (nextRIdx === rIdx) return;

      const activeRect = active.getBoundingClientRect();
      const centerX = activeRect.left + activeRect.width / 2;
      focusClosestInRow(root, availableRows[nextRIdx], centerX, profile.audioCuesEnabled);
    },
    [handleSeekBy, revealControls, scheduleHide, focusPlayButton, profile.audioCuesEnabled]
  );

  // Keyboard & TV Media Remote keys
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
      } else if (e.key === 'MediaPlayPause') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'MediaFastForward' || e.key === 'MediaTrackNext') {
        e.preventDefault();
        handleSeekBy(SEEK_STEP_SEC);
      } else if (e.key === 'MediaRewind' || e.key === 'MediaTrackPrevious') {
        e.preventDefault();
        handleSeekBy(-SEEK_STEP_SEC);
      } else if (e.key === ' ') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'Enter') {
        const active = document.activeElement as HTMLElement | null;
        if (!controlsVisibleRef.current) {
          e.preventDefault();
          handleTogglePlay();
        } else if (active?.dataset.rpRow === 'timeline') {
          e.preventDefault();
          handleTogglePlay();
        } else if (!active || !containerRef.current?.contains(active)) {
          e.preventDefault();
          focusPlayButton();
        } else {
          scheduleHide();
        }
      } else if (lower === 'm') {
        handleToggleMute();
      } else if (lower === 'r') {
        handleReloadStream();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleAdjustVolume(-0.1);
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        handleAdjustVolume(0.1);
      } else if (lower === 'f') {
        toggleFullscreen();
      } else if (lower === 'p') {
        setPointerPassThrough((v) => !v);
      } else if (lower === 's') {
        handleCycleServer();
      } else if (lower === 'q') {
        setShowQualityPicker((v) => !v);
        setShowServerPicker(false);
        setShowEpisodePicker(false);
        setShowMoodCheck(false);
      } else if (lower === 'e' && !isMovie) {
        setShowEpisodePicker((v) => !v);
        setShowServerPicker(false);
        setShowQualityPicker(false);
        setShowMoodCheck(false);
      } else if (e.key === '[') {
        if (e.shiftKey) handleStepEpisode(-1);
        else handleSeekBy(-SEEK_STEP_SEC, true);
      } else if (e.key === ']') {
        if (e.shiftKey) handleStepEpisode(1);
        else handleSeekBy(SEEK_STEP_SEC, true);
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [
    moveRemoteFocus,
    handleBackAction,
    handleTogglePlay,
    handleSeekBy,
    focusPlayButton,
    scheduleHide,
    handleToggleMute,
    handleReloadStream,
    handleAdjustVolume,
    handleCycleServer,
    toggleFullscreen,
    handleStepEpisode,
    isMovie,
  ]);

  // Xbox Series S / Gamepad polling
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
            handleTogglePlay();
            return;
          }
          const active = document.activeElement as HTMLElement | null;
          if (active?.dataset.rpRow === 'timeline') {
            handleTogglePlay();
          } else if (active && containerRef.current?.contains(active) && active.tagName === 'BUTTON') {
            active.click();
          } else {
            focusPlayButton();
          }
        });
        press('b', Boolean(pad.buttons[1]?.pressed), () => {
          handleBackAction();
          playFocusCue('back', profile.audioCuesEnabled);
        });
        press('x', Boolean(pad.buttons[2]?.pressed), () => handleTogglePlay());
        press('y', Boolean(pad.buttons[3]?.pressed), () => {
          if (!isMovie) {
            setShowEpisodePicker((v) => !v);
            setShowServerPicker(false);
            setShowQualityPicker(false);
            setShowMoodCheck(false);
          } else if (controlsVisibleRef.current && isPlayingRef.current) {
            setControlsVisible(false);
          } else {
            revealControls(true);
          }
        });
        press('lb', Boolean(pad.buttons[4]?.pressed), () => handleSeekBy(-SEEK_STEP_SEC));
        press('rb', Boolean(pad.buttons[5]?.pressed), () => handleSeekBy(SEEK_STEP_SEC));
        press('lt', Boolean(pad.buttons[6]?.pressed), () => handleStepEpisode(-1));
        press('rt', Boolean(pad.buttons[7]?.pressed), () => handleStepEpisode(1));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [
    moveRemoteFocus,
    handleTogglePlay,
    focusPlayButton,
    handleBackAction,
    isMovie,
    revealControls,
    handleSeekBy,
    handleStepEpisode,
    profile.audioCuesEnabled,
  ]);

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const showSkipIntro = remoteReady && !isMovie && currentTime >= 5 && currentTime <= 210 && !showEpisodePicker && !showMoodCheck;
  const showUpNextSoon =
    remoteReady &&
    !isMovie &&
    duration > 180 &&
    duration - currentTime <= 120 &&
    autoNextRemaining === null &&
    !showEpisodePicker &&
    !showMoodCheck;
  const showPausedOverlay =
    remoteReady &&
    !isPlaying &&
    !hudFlash &&
    !showEpisodePicker &&
    !showServerPicker &&
    !showQualityPicker &&
    !showMoodCheck &&
    !pointerPassThrough;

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
      aria-label={`Remote Player: ${item.title}`}
    >
      {/* Edge-to-Edge Sandboxed VidPrime Video Canvas */}
      <iframe
        ref={iframeRef}
        key={`remote-${activeSourceId}-${season}-${episode}-${reloadNonce}-${shieldEnabled ? 'shield' : 'open'}`}
        src={resolved.url}
        title={`${item.title} remote-controlled player`}
        className="absolute inset-0 w-full h-full border-0 bg-black"
        allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
        referrerPolicy="origin"
        {...(shieldEnabled ? { sandbox: POPUP_SHIELD_SANDBOX } : {})}
        onLoad={() => {
          sendCommand({ action: 'getStatus' });
        }}
      />

      {/* Remote Lock Shield: prevents iframe from stealing D-pad/keyboard focus OR ad taps! */}
      {!pointerPassThrough && (
        <div
          className="absolute inset-0 z-10 bg-transparent cursor-pointer"
          onClick={() => {
            if (!controlsVisibleRef.current) {
              revealControls(true);
            } else {
              handleTogglePlay();
            }
          }}
          aria-hidden="true"
        />
      )}

      {/* Brief Center Action HUD Flash (Play / Pause / Seek / Volume / Speed) */}
      {hudFlash && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="rounded-full bg-black/80 border border-white/15 px-7 py-5 flex items-center gap-3 shadow-2xl">
            {hudFlash.icon === 'play' && <Play className="w-8 h-8 fill-white text-white" aria-hidden="true" />}
            {hudFlash.icon === 'pause' && <Pause className="w-8 h-8 fill-white text-white" aria-hidden="true" />}
            {hudFlash.icon === 'back' && <RotateCcw className="w-8 h-8 text-cyan-300" aria-hidden="true" />}
            {hudFlash.icon === 'fwd' && <RotateCw className="w-8 h-8 text-cyan-300" aria-hidden="true" />}
            {hudFlash.icon === 'mute' && <VolumeX className="w-8 h-8 text-rose-300" aria-hidden="true" />}
            {hudFlash.icon === 'unmute' && <Volume2 className="w-8 h-8 text-white" aria-hidden="true" />}
            {hudFlash.icon === 'vol' && <Volume1 className="w-8 h-8 text-cyan-300" aria-hidden="true" />}
            <span className="font-display text-2xl font-bold text-white tabular-nums">
              {hudFlash.label}
            </span>
          </div>
        </div>
      )}

      {/* Persistent Center Play Button when Paused */}
      {showPausedOverlay && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label="Resume playback"
            className="pointer-events-auto group flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
          >
            <span className="w-20 h-20 rounded-full bg-black/65 border-2 border-white/80 group-hover:bg-cyan-400 group-hover:border-cyan-300 group-hover:scale-105 text-white group-hover:text-slate-950 flex items-center justify-center shadow-2xl transition-all duration-150">
              <Play className="w-9 h-9 fill-current ml-1" aria-hidden="true" />
            </span>
            <span className="px-3 py-1 rounded-full bg-black/75 border border-white/15 text-xs font-semibold tracking-wide text-white/90">
              Paused
            </span>
          </button>
        </div>
      )}

      {/* Pointer Pass-Through Active Banner (when user clicks CC / Audio inside host player) */}
      {pointerPassThrough && (
        <div className="absolute top-6 left-1/2 -translate-x-1/2 z-40 rounded-full bg-amber-400 text-black px-5 py-2.5 flex items-center gap-3 text-sm font-semibold shadow-2xl whitespace-nowrap">
          <MousePointerClick className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Tap the video&apos;s gear / CC icon for quality, audio &amp; subtitles</span>
          <button
            type="button"
            onClick={() => {
              setPointerPassThrough(false);
              window.setTimeout(() => focusPlayButton(), 30);
            }}
            className="px-3.5 py-1.5 rounded-full bg-black text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            Back to Remote (P / Esc)
          </button>
        </div>
      )}

      {/* Top Gradient Header (auto-hides cleanly when playing & idle) */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-black/95 via-black/55 to-transparent px-6 sm:px-9 pt-5 pb-14 transition-[opacity,transform] duration-200 ease-out will-change-transform ${
          controlsVisible && !pointerPassThrough ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-3'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto flex items-center gap-4 min-w-0"
          >
            <button
              type="button"
              data-rp-row="top"
              onClick={handleBackAction}
              aria-label="Back"
              className={`w-12 h-12 rounded-full bg-black/55 hover:bg-white/15 text-white flex items-center justify-center shrink-0 cursor-pointer ${FOCUS_RING}`}
            >
              <ArrowLeft className="w-6 h-6" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-2xl font-bold text-white truncate leading-tight">
                {item.title}
              </h1>
              <p className="text-xs sm:text-sm text-white/75 flex items-center gap-x-2 min-w-0">
                {isMovie ? (
                  <span className="tabular-nums truncate min-w-0">
                    {item.year || 'Movie'}
                    {item.runtimeMin ? ` · ${item.runtimeMin}m` : ''}
                  </span>
                ) : (
                  <span className="tabular-nums truncate min-w-0">
                    <span className="font-semibold text-white">S{season}:E{episode}</span>
                    {currentEpMeta?.title ? `  ${currentEpMeta.title}` : ''}
                  </span>
                )}
                <span className="text-emerald-300 font-medium flex items-center gap-1 shrink-0 whitespace-nowrap">
                  · <Shield className="w-3.5 h-3.5" aria-hidden="true" /> Remote Player
                </span>
              </p>
            </div>
          </div>

          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto flex items-center justify-end gap-1.5 sm:gap-2 shrink-0 flex-nowrap"
          >
            <button
              type="button"
              data-rp-row="top"
              onClick={() => setShieldEnabled((v) => !v)}
              aria-pressed={shieldEnabled}
              className={`min-h-[40px] px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${FOCUS_RING} ${
                shieldEnabled
                  ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                  : 'bg-black/55 border border-white/15 text-white/80'
              }`}
            >
              {shieldEnabled ? (
                <Shield className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <ShieldOff className="w-3.5 h-3.5 text-white/55" aria-hidden="true" />
              )}
              <span className="hidden lg:inline">Shield: </span>{shieldEnabled ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              data-rp-row="top"
              onClick={() => setPointerPassThrough(true)}
              title="Tap inside video for CC, audio, or quality (P)"
              className={`min-h-[40px] px-3 rounded-full bg-black/55 border border-white/15 hover:bg-white/15 text-xs font-semibold text-white/90 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${FOCUS_RING}`}
            >
              <MousePointerClick className="w-3.5 h-3.5" aria-hidden="true" />
              CC / Audio
            </button>

            <button
              type="button"
              data-rp-row="top"
              data-rp-server-btn="true"
              onClick={() => {
                setShowServerPicker((v) => !v);
                setShowQualityPicker(false);
                setShowEpisodePicker(false);
                setShowMoodCheck(false);
              }}
              aria-expanded={showServerPicker}
              className={`min-h-[40px] px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${FOCUS_RING} ${
                showServerPicker
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-black/55 border border-white/15 hover:bg-white/15 text-white/95'
              }`}
            >
              <Server className="w-3.5 h-3.5" aria-hidden="true" />
              {activeSource?.label || 'Server'}
            </button>

            <button
              type="button"
              data-rp-row="top"
              data-rp-quality-btn="true"
              onClick={() => {
                setShowQualityPicker((v) => !v);
                setShowServerPicker(false);
                setShowEpisodePicker(false);
                setShowMoodCheck(false);
              }}
              aria-expanded={showQualityPicker}
              className={`min-h-[40px] px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${FOCUS_RING} ${
                showQualityPicker
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-black/55 border border-white/15 hover:bg-white/15 text-white/95'
              }`}
            >
              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
              Stream Menu
            </button>

            <button
              type="button"
              data-rp-row="top"
              onClick={handleReloadStream}
              aria-label="Reload stream"
              title="Reload stream (R)"
              className={`min-h-[40px] px-3 rounded-full bg-black/55 border border-white/15 hover:bg-white/15 text-xs font-semibold text-white/90 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${FOCUS_RING}`}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Reload</span>
            </button>

            <button
              type="button"
              data-rp-row="top"
              onClick={onSwitchMultiServer}
              className={`min-h-[40px] px-3 rounded-full bg-black/55 border border-white/15 hover:bg-white/15 text-xs font-semibold text-white/90 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${FOCUS_RING}`}
            >
              <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Multi-server</span>
            </button>

            <button
              type="button"
              data-rp-row="top"
              onClick={onOpenFullControls}
              className={`min-h-[40px] px-3 rounded-full bg-black/55 border border-white/15 hover:bg-white/15 text-xs font-semibold text-white/85 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${FOCUS_RING}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">All servers</span>
            </button>

            <button
              type="button"
              data-rp-row="top"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className={`w-10 h-10 rounded-full bg-black/55 border border-white/15 hover:bg-white/15 text-white flex items-center justify-center shrink-0 cursor-pointer ${FOCUS_RING}`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Netflix-Style Remote Transport Bar (solid lower zone hides duplicate host controls) */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 transition-[opacity,transform] duration-200 ease-out will-change-transform ${
          controlsVisible && !pointerPassThrough ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
        }`}
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-0 -top-24 bottom-0 bg-gradient-to-t from-black via-black/95 via-55% to-transparent"
        />
        <div className="relative px-6 sm:px-9 pt-12 pb-6">
        {/* 3-Server Picker Drawer (VidPrime / CineSrc / VidSrc PM) */}
        {showServerPicker && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mb-5 rounded-2xl bg-[#101014]/95 border border-white/15 p-4 sm:p-5 space-y-3 shadow-2xl max-w-3xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-cyan-300" aria-hidden="true" />
                  Switch Server (3 sandboxed servers)
                </h2>
                <p className="text-xs text-white/60 mt-0.5">
                  Press S anytime to cycle servers. Note: CineSrc and VidSrc PM currently route through VidPrime upstream — open All servers for separate hosts like VidLink or VidSrc TO.
                </p>
              </div>
              <button
                type="button"
                data-rp-row="servers"
                onClick={handleBackAction}
                aria-label="Close server picker"
                className={`w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer ${FOCUS_RING}`}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {sandboxSources.map((src, idx) => {
                const selected = src.id === activeSource?.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    data-rp-row="servers"
                    data-rp-active-server={selected ? 'true' : undefined}
                    onClick={() => handleSelectServer(src.id)}
                    className={`min-h-[48px] px-5 rounded-xl font-semibold text-sm flex items-center gap-2 cursor-pointer border ${FOCUS_RING} ${
                      selected
                        ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                        : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                    }`}
                  >
                    <span className="font-mono text-xs opacity-70">{idx + 1}</span>
                    {src.label}
                    {selected && <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" />}
                  </button>
                );
              })}
              <button
                type="button"
                data-rp-row="servers"
                onClick={onOpenFullControls}
                className={`min-h-[48px] px-4 rounded-xl bg-white/5 border border-white/15 hover:bg-white/15 text-xs font-semibold text-white/85 cursor-pointer ${FOCUS_RING}`}
              >
                All servers (VidLink / VidSrc TO)
              </button>
            </div>
          </div>
        )}

        {/* Honest Stream & Quality Menu Drawer (real working remote controls + 1-press access to host quality menu) */}
        {showQualityPicker && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mb-5 rounded-2xl bg-[#101014]/95 border border-white/15 p-4 sm:p-5 space-y-4 shadow-2xl max-w-4xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Settings className="w-4 h-4 text-cyan-300" aria-hidden="true" />
                  Stream &amp; Quality Menu
                </h2>
                <p className="text-xs text-white/65 mt-1 max-w-2xl leading-relaxed">
                  Resolution and internal stream mirrors are controlled inside the video host&apos;s own menu (remote API doesn&apos;t expose quality switching). Open it below to pick resolution, audio, or subtitles, then press P or Esc to return.
                </p>
              </div>
              <button
                type="button"
                data-rp-row="quality"
                onClick={handleBackAction}
                aria-label="Close stream menu"
                className={`w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer ${FOCUS_RING}`}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-rp-row="quality"
                data-rp-active-quality="true"
                onClick={handleOpenHostQualityMenu}
                className={`min-h-[48px] px-5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-sm flex items-center gap-2 cursor-pointer ${FOCUS_RING}`}
              >
                <MousePointerClick className="w-4 h-4" aria-hidden="true" />
                Open Quality / CC / Audio Menu
              </button>

              <button
                type="button"
                data-rp-row="quality"
                onClick={() => setShieldEnabled((v) => !v)}
                aria-pressed={shieldEnabled}
                className={`min-h-[48px] px-4 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${FOCUS_RING} ${
                  shieldEnabled
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-white/10 border-white/15 text-white/85'
                }`}
              >
                {shieldEnabled ? (
                  <Shield className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                ) : (
                  <ShieldOff className="w-4 h-4 text-white/60" aria-hidden="true" />
                )}
                Shield: {shieldEnabled ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                data-rp-row="quality"
                onClick={() => {
                  setShowQualityPicker(false);
                  handleReloadStream();
                }}
                className={`min-h-[48px] px-4 rounded-xl bg-white/10 border border-white/15 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${FOCUS_RING}`}
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                Reload stream
              </button>

              <button
                type="button"
                data-rp-row="quality"
                onClick={() => {
                  setShowQualityPicker(false);
                  setShowServerPicker(true);
                }}
                className={`min-h-[48px] px-4 rounded-xl bg-white/10 border border-white/15 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${FOCUS_RING}`}
              >
                <Server className="w-4 h-4" aria-hidden="true" />
                Switch server
              </button>

              <button
                type="button"
                data-rp-row="quality"
                onClick={onOpenFullControls}
                className={`min-h-[48px] px-4 rounded-xl bg-white/5 border border-white/15 hover:bg-white/15 text-white/85 text-xs font-semibold whitespace-nowrap cursor-pointer ${FOCUS_RING}`}
              >
                Try other hosts
              </button>
            </div>

            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-white/60 mr-1">Playback speed</span>
              {SPEED_OPTIONS.map((rate) => {
                const selected = speed === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    data-rp-row="quality"
                    aria-pressed={selected}
                    onClick={() => handleSetSpeed(rate)}
                    className={`min-h-[38px] px-3.5 rounded-lg font-mono text-xs font-bold border cursor-pointer ${FOCUS_RING} ${
                      selected
                        ? 'bg-white border-white text-black'
                        : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                    }`}
                  >
                    {rate}×
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Episodes Drawer (big horizontal remote buttons) */}
        {!isMovie && showEpisodePicker && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mb-5 rounded-2xl bg-[#101014]/95 border border-white/15 p-4 sm:p-5 space-y-3 shadow-2xl max-w-5xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {Array.from({ length: maxSeasons }, (_, i) => i + 1).map((sNum) => (
                  <button
                    key={sNum}
                    type="button"
                    data-rp-row="seasons"
                    onClick={() => {
                      setSeason(sNum);
                      setEpisode(1);
                    }}
                    className={`min-h-[40px] px-4 rounded-full text-sm font-semibold cursor-pointer ${FOCUS_RING} ${
                      season === sNum
                        ? 'bg-white text-black'
                        : 'bg-white/10 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    Season {sNum}
                  </button>
                ))}
              </div>
              <button
                type="button"
                data-rp-row="seasons"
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
                    data-rp-row="episodes"
                    data-rp-active-ep={active ? 'true' : undefined}
                    onClick={() => {
                      setEpisode(epNum);
                      setShowEpisodePicker(false);
                      window.setTimeout(() => focusPlayButton(), 40);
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
                      <span className={`text-xs truncate mt-0.5 ${active ? 'text-black/75' : 'text-white/65'}`}>
                        {epInfo.title}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Post-watch Mood Check-in */}
        {showMoodCheck && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mb-4 rounded-2xl bg-[#101014]/95 border border-white/15 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 max-w-4xl shadow-2xl"
          >
            <p className="text-sm font-semibold text-white">How was {item.title}?</p>
            <div className="flex flex-wrap items-center gap-2">
              {QUICK_MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  data-rp-row="moods"
                  onClick={() => {
                    onSaveMoodCheckIn(item, m, m === 'Loved it' ? 9 : m === 'Meh' ? 5 : undefined);
                    setShowMoodCheck(false);
                    window.setTimeout(() => focusPlayButton(), 30);
                  }}
                  className={`min-h-[40px] px-4 rounded-full bg-white/10 hover:bg-white hover:text-black text-sm font-medium text-white cursor-pointer ${FOCUS_RING}`}
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                data-rp-row="moods"
                onClick={handleBackAction}
                className={`min-h-[40px] px-3 rounded-full text-sm text-white/60 hover:text-white cursor-pointer ${FOCUS_RING}`}
              >
                Skip
              </button>
            </div>
          </div>
        )}

        {/* Saved Timestamp Resume Offer */}
        {showResumeOffer && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mb-4 inline-flex items-center gap-3 rounded-full bg-[#121620]/95 border border-cyan-400/50 pl-5 pr-2 py-2 shadow-2xl"
          >
            <span className="text-sm text-white">
              Saved spot: <strong className="font-mono text-cyan-300">{formatTimestamp(savedBookmarkSec)}</strong>
            </span>
            <button
              type="button"
              data-rp-row="resume"
              onClick={() => {
                handleSeekTo(savedBookmarkSec);
                setDismissedResumeKey(epKey);
                sendCommand({ action: 'play' });
                setIsPlaying(true);
              }}
              className={`min-h-[36px] px-4 rounded-full bg-cyan-400 text-slate-950 font-semibold text-xs cursor-pointer ${FOCUS_RING}`}
            >
              Resume here
            </button>
            <button
              type="button"
              data-rp-row="resume"
              onClick={() => setDismissedResumeKey(epKey)}
              aria-label="Start from beginning"
              className={`w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Auto-Next Countdown Card */}
        {autoNextRemaining !== null && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mb-4 inline-flex items-center gap-4 rounded-2xl bg-[#121216]/95 border border-white/15 px-5 py-3.5 shadow-2xl"
          >
            <div>
              <p className="text-xs text-white/65">Up next</p>
              <p className="text-base font-bold text-white tabular-nums">
                Episode {episode + 1} in {autoNextRemaining}s
              </p>
            </div>
            <button
              type="button"
              data-rp-row="autonext"
              onClick={() => {
                setAutoNextRemaining(null);
                setEpisode((ep) => ep + 1);
              }}
              className={`min-h-[42px] px-5 rounded-full bg-white text-black font-semibold text-sm cursor-pointer ${FOCUS_RING}`}
            >
              Play now
            </button>
            <button
              type="button"
              data-rp-row="autonext"
              onClick={() => setAutoNextRemaining(null)}
              aria-label="Cancel auto-next"
              className={`w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Floating Skip Intro & Up Next Highlight Pills */}
        {(showSkipIntro || showUpNextSoon) && (
          <div
            onPointerEnter={chromeEnter}
            onPointerLeave={chromeLeave}
            className="pointer-events-auto mb-3 flex flex-wrap items-center justify-end gap-2.5"
          >
            {showSkipIntro && (
              <button
                type="button"
                data-rp-row="skip"
                onClick={() => handleSeekBy(SKIP_INTRO_SEC)}
                className={`min-h-[46px] px-5 rounded-xl bg-white text-black font-bold text-sm hover:bg-cyan-200 flex items-center gap-2 shadow-2xl cursor-pointer ${FOCUS_RING}`}
              >
                <SkipForward className="w-4 h-4 fill-current" aria-hidden="true" />
                Skip Intro (+{SKIP_INTRO_SEC}s)
              </button>
            )}
            {showUpNextSoon && (
              <button
                type="button"
                data-rp-row="skip"
                onClick={() => handleStepEpisode(1)}
                className={`min-h-[46px] px-5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-sm hover:bg-cyan-300 flex items-center gap-2 shadow-2xl cursor-pointer ${FOCUS_RING}`}
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
                Up Next: E{episode + 1}
              </button>
            )}
          </div>
        )}

        {/* Live Remote-Controllable Timeline Scrubber */}
        <div
          onPointerEnter={chromeEnter}
          onPointerLeave={chromeLeave}
          className="pointer-events-auto flex items-center gap-4 mb-4"
        >
          <span className="font-mono text-xs sm:text-sm text-white/90 tabular-nums min-w-[54px]">
            {formatTimestamp(Math.floor(currentTime)) || '0:00'}
          </span>
          <div
            role="slider"
            tabIndex={0}
            data-rp-row="timeline"
            aria-label="Video timeline — Left and Right arrows seek, repeat to scrub faster"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration || 0)}
            aria-valuenow={Math.round(currentTime)}
            onFocus={() => setTimelineFocused(true)}
            onBlur={() => setTimelineFocused(false)}
            onClick={(e) => {
              if (duration <= 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              handleSeekTo(ratio * duration);
            }}
            className="relative flex-1 py-3 cursor-pointer group focus:outline-none focus-visible:outline-none"
          >
            {timelineFocused && (
              <div
                className="pointer-events-none absolute -top-7 -translate-x-1/2 px-2.5 py-0.5 rounded-md bg-white text-black font-mono text-xs font-bold tabular-nums shadow-lg whitespace-nowrap"
                style={{ left: `${Math.min(96, Math.max(4, progressPct))}%` }}
              >
                {formatTimestamp(Math.floor(currentTime)) || '0:00'}
              </div>
            )}
            <div className="h-2 group-focus:h-3 rounded-full bg-white/25 overflow-hidden transition-all duration-150 group-focus:ring-2 group-focus:ring-cyan-400/70">
              <div
                className="h-full bg-cyan-400 rounded-full"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 group-focus:w-6 group-focus:h-6 rounded-full bg-white ring-2 ring-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.85)] transition-all duration-150"
              style={{ left: `${progressPct}%` }}
            />
          </div>
          <span className="font-mono text-xs sm:text-sm text-white/75 tabular-nums min-w-[54px] text-right">
            {duration > 0 ? formatTimestamp(Math.floor(duration)) : '--:--'}
          </span>
        </div>

        {/* Big Clean Remote Transport Buttons */}
        <div
          onPointerEnter={chromeEnter}
          onPointerLeave={chromeLeave}
          className="pointer-events-auto flex flex-wrap items-center justify-between gap-3"
        >
          {/* Left Transport Cluster */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              data-rp-row="transport"
              onClick={() => handleSeekBy(-SEEK_STEP_SEC, true)}
              aria-label="Rewind 10 seconds"
              className={`min-h-[48px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold text-sm flex items-center gap-1.5 cursor-pointer ${FOCUS_RING}`}
            >
              <RotateCcw className="w-5 h-5" aria-hidden="true" />
              <span className="hidden sm:inline">10s</span>
            </button>

            <button
              type="button"
              data-rp-row="transport"
              data-rp-primary="true"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className={`w-14 h-14 rounded-full bg-white hover:bg-white/90 text-black flex items-center justify-center shrink-0 cursor-pointer shadow-xl ${FOCUS_RING}`}
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-black" aria-hidden="true" />
              ) : (
                <Play className="w-7 h-7 fill-black ml-0.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              data-rp-row="transport"
              onClick={() => handleSeekBy(SEEK_STEP_SEC, true)}
              aria-label="Forward 10 seconds"
              className={`min-h-[48px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold text-sm flex items-center gap-1.5 cursor-pointer ${FOCUS_RING}`}
            >
              <span className="hidden sm:inline">10s</span>
              <RotateCw className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-1 rounded-full bg-white/10 p-1">
              <button
                type="button"
                data-rp-row="transport"
                onClick={() => handleAdjustVolume(-0.1)}
                aria-label="Volume down"
                className={`w-9 h-9 rounded-full hover:bg-white/20 text-white flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-rp-row="transport"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className={`min-w-[40px] h-9 px-2 rounded-full hover:bg-white/20 text-white flex items-center justify-center gap-1 cursor-pointer ${FOCUS_RING}`}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-rose-300" aria-hidden="true" />
                ) : volume < 0.5 ? (
                  <Volume1 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                )}
                <span className="hidden md:inline font-mono text-xs tabular-nums text-white/85">
                  {isMuted ? '0%' : `${Math.round(volume * 100)}%`}
                </span>
              </button>
              <button
                type="button"
                data-rp-row="transport"
                onClick={() => handleAdjustVolume(0.1)}
                aria-label="Volume up"
                className={`w-9 h-9 rounded-full hover:bg-white/20 text-white flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              data-rp-row="transport"
              onClick={handleCycleSpeed}
              aria-label={`Playback speed ${speed}x`}
              className={`min-h-[48px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-mono text-sm font-semibold tabular-nums cursor-pointer ${FOCUS_RING}`}
            >
              {speed}×
            </button>
          </div>

          {/* Right Episode & Action Cluster */}
          <div className="flex flex-wrap items-center gap-2">
            {!isMovie && (
              <>
                <button
                  type="button"
                  data-rp-row="transport"
                  onClick={() => handleStepEpisode(-1)}
                  disabled={season === 1 && episode === 1}
                  className={`min-h-[48px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-35 disabled:pointer-events-none text-white text-sm font-semibold flex items-center gap-1 cursor-pointer ${FOCUS_RING}`}
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  Prev
                </button>
                <button
                  type="button"
                  data-rp-row="transport"
                  data-rp-episodes-btn="true"
                  onClick={() => {
                    setShowEpisodePicker((v) => !v);
                    setShowServerPicker(false);
                    setShowQualityPicker(false);
                    setShowMoodCheck(false);
                  }}
                  aria-expanded={showEpisodePicker}
                  className={`min-h-[48px] px-4 rounded-full text-sm font-semibold flex items-center gap-2 cursor-pointer ${FOCUS_RING} ${
                    showEpisodePicker ? 'bg-white text-black' : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  <Layers className="w-4 h-4" aria-hidden="true" />
                  Episodes
                </button>
                <button
                  type="button"
                  data-rp-row="transport"
                  onClick={() => handleStepEpisode(1)}
                  className={`min-h-[48px] px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-sm font-semibold flex items-center gap-1 cursor-pointer ${FOCUS_RING}`}
                >
                  Next Ep
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </>
            )}

            <button
              type="button"
              data-rp-row="transport"
              onClick={handleFinishEpisode}
              className={`min-h-[48px] px-4 rounded-full text-sm font-semibold flex items-center gap-2 cursor-pointer ${FOCUS_RING} ${
                currentEpWatched
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              {currentEpWatched ? 'Watched' : 'Mark watched'}
            </button>
          </div>
        </div>
        </div>
      </div>

      {/* Slow Host Fallback Banner */}
      {stalled && !remoteReady && (
        <div
          onPointerEnter={chromeEnter}
          onPointerLeave={chromeLeave}
          className="absolute top-24 right-6 z-40 max-w-sm bg-[#121216]/95 border border-white/15 rounded-2xl p-5 space-y-3 shadow-2xl"
        >
          <p className="text-base font-bold text-white">Waiting for stream to respond</p>
          <p className="text-sm text-white/70">
            Reload VidPrime or switch to alternate sandboxed servers (CineSrc / VidSrc PM).
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className={`min-h-[42px] px-4 rounded-full bg-white text-black font-semibold text-sm cursor-pointer ${FOCUS_RING}`}
            >
              Reload
            </button>
            <button
              type="button"
              onClick={onSwitchMultiServer}
              className={`min-h-[42px] px-4 rounded-full bg-white/10 hover:bg-white/20 text-sm text-white cursor-pointer ${FOCUS_RING}`}
            >
              Other servers
            </button>
          </div>
        </div>
      )}

      {/* Shared Room Sync Countdown */}
      {syncRemainingSec !== null && (
        <div className="absolute inset-0 z-50 bg-black/80 flex flex-col items-center justify-center p-6 text-center space-y-4">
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
    </div>
  );
}
