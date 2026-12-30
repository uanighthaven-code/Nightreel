import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  SkipForward,
  RotateCw,
  ExternalLink,
  Ban,
  Maximize2,
  SunMedium,
  Clock,
  Users,
  Check,
  SlidersHorizontal,
  Shield,
  ShieldOff,
} from 'lucide-react';
import {
  buildSourceUrl,
  getAllSources,
  getEnabledSources,
  getNextSourceId,
  isSafeHttpUrl,
  pickBestDefaultSourceId,
} from '../utils/sources';
import { formatTimestamp, parseTimestamp } from '../utils/stats';
import type { MediaItem, Profile, ProfileItemState, Room, SourceSettings } from '../types';

const QUICK_MOODS = ['Loved it', 'Mind-blown', 'Cozy', 'Thrilled', 'Moved', 'Meh'];

interface PlayerStageProps {
  item: MediaItem;
  initialSeason: number;
  initialEpisode: number;
  profile: Profile;
  room: Room | null;
  itemState?: ProfileItemState;
  sourceSettings: SourceSettings;
  onClose: () => void;
  onSaveSourceSettings: (next: SourceSettings) => void;
  onRecordPlayback: (
    item: MediaItem,
    season: number,
    episode: number,
    sourceId: string,
    timestampSec?: number
  ) => void;
  onMarkEpisodeComplete: (item: MediaItem, season: number, episode: number) => void;
  onSaveMoodCheckIn: (item: MediaItem, mood: string, rating?: number) => void;
  onStartSyncTimer: (item: MediaItem, season: number, episode: number, delaySec: number) => void;
  onCancelSyncTimer: () => void;
  onUpdateDimLevel: (level: number) => void;
  onToggleAutoNext: (enabled: boolean) => void;
}

export function PlayerStage({
  item,
  initialSeason,
  initialEpisode,
  profile,
  room,
  itemState,
  sourceSettings,
  onClose,
  onSaveSourceSettings,
  onRecordPlayback,
  onMarkEpisodeComplete,
  onSaveMoodCheckIn,
  onStartSyncTimer,
  onCancelSyncTimer,
  onUpdateDimLevel,
  onToggleAutoNext,
}: PlayerStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [season, setSeason] = useState(initialSeason);
  const [episode, setEpisode] = useState(initialEpisode);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [stalled, setStalled] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [showCustomPanel, setShowCustomPanel] = useState(false);
  const [showMoodCheck, setShowMoodCheck] = useState(false);
  const [autoNextRemaining, setAutoNextRemaining] = useState<number | null>(null);
  const [bookmarkInput, setBookmarkInput] = useState(
    formatTimestamp(itemState?.episodeNotes?.[`${initialSeason}-${initialEpisode}`]?.timestampSec)
  );
  const [syncRemainingSec, setSyncRemainingSec] = useState<number | null>(null);

  useEffect(() => {
    setBookmarkInput(
      formatTimestamp(itemState?.episodeNotes?.[`${season}-${episode}`]?.timestampSec)
    );
  }, [item.id, season, episode, itemState?.episodeNotes]);

  const [proxyDraft, setProxyDraft] = useState(sourceSettings.proxyPrefix || '');
  const [customLabel, setCustomLabel] = useState('');
  const [customMovieTpl, setCustomMovieTpl] = useState('');
  const [customTvTpl, setCustomTvTpl] = useState('');
  const [customError, setCustomError] = useState('');

  const enabledSources = useMemo(() => getEnabledSources(sourceSettings), [sourceSettings]);
  const allSources = useMemo(() => getAllSources(sourceSettings), [sourceSettings]);

  const defaultSourceId = pickBestDefaultSourceId(item, sourceSettings, itemState?.lastSourceId);

  const [sourceId, setSourceId] = useState(defaultSourceId);

  const activeSource = enabledSources.find((s) => s.id === sourceId) || enabledSources[0] || allSources[0];
  const resolved = useMemo(
    () =>
      activeSource
        ? buildSourceUrl(activeSource, item, season, episode, sourceSettings.proxyPrefix)
        : { url: '', rawUrl: '', usesCustomDirect: false, missingExternalId: true, needsTmdbId: false },
    [activeSource, item, season, episode, sourceSettings.proxyPrefix]
  );

  // Stall fallback timer (if iframe does not emit load within 11s)
  useEffect(() => {
    setStalled(false);
    setLoadedOnce(false);
    const t = window.setTimeout(() => {
      setStalled(true);
    }, 11000);
    return () => window.clearTimeout(t);
  }, [sourceId, season, episode, reloadNonce, resolved.url]);

  // Record last working source & quick-resume entry
  useEffect(() => {
    if (activeSource) {
      onRecordPlayback(item, season, episode, activeSource.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, season, episode, sourceId]);

  // Auto-next episode countdown timer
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

  // Press-Play-Together room sync countdown ticker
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

  // Player keyboard shortcuts (N = next source, F = fullscreen, D = dimmer, Escape = close)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'n') {
        handleNextSource();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'd') {
        onUpdateDimLevel(profile.theaterDimLevel > 0 ? 0 : 65);
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleNextSource = () => {
    const nextId = getNextSourceId(sourceId, sourceSettings);
    if (nextId) {
      setSourceId(nextId);
      setReloadNonce((n) => n + 1);
    }
  };

  const handleMarkBroken = () => {
    if (!activeSource) return;
    const disabled = Array.from(new Set([...(sourceSettings.disabledSourceIds || []), activeSource.id]));
    const nextSettings: SourceSettings = { ...sourceSettings, disabledSourceIds: disabled };
    onSaveSourceSettings(nextSettings);
    const nextId = getNextSourceId(activeSource.id, nextSettings);
    if (nextId) {
      setSourceId(nextId);
      setReloadNonce((n) => n + 1);
    }
  };

  const handleRestoreSource = (id: string) => {
    const nextSettings: SourceSettings = {
      ...sourceSettings,
      disabledSourceIds: sourceSettings.disabledSourceIds.filter((x) => x !== id),
    };
    onSaveSourceSettings(nextSettings);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (el.requestFullscreen) {
      void el.requestFullscreen();
    }
  };

  const handleFinishEpisode = () => {
    onMarkEpisodeComplete(item, season, episode);
    setShowMoodCheck(true);
    if (item.type !== 'movie' && profile.autoNextEnabled) {
      setAutoNextRemaining(10);
    }
  };

  const handleSaveBookmark = () => {
    const secs = parseTimestamp(bookmarkInput);
    onRecordPlayback(item, season, episode, activeSource?.id || 'vidlink', secs);
  };

  const handleSaveCustomTemplate = () => {
    if (!customLabel.trim() || !customMovieTpl.trim()) {
      setCustomError('Enter a name and at least a movie URL pattern.');
      return;
    }
    const sampleMovie = customMovieTpl
      .trim()
      .replaceAll('{id}', '123')
      .replaceAll('{tmdb_id}', '123');
    if (!isSafeHttpUrl(sampleMovie)) {
      setCustomError('Movie URL pattern must start with https:// or http://');
      return;
    }
    if (customTvTpl.trim()) {
      const sampleTv = customTvTpl
        .trim()
        .replaceAll('{id}', '123')
        .replaceAll('{tmdb_id}', '123')
        .replaceAll('{season}', '1')
        .replaceAll('{episode}', '1');
      if (!isSafeHttpUrl(sampleTv)) {
        setCustomError('TV URL pattern must start with https:// or http://');
        return;
      }
    }
    const nextProxy = proxyDraft.trim();
    if (nextProxy && !isSafeHttpUrl(nextProxy)) {
      setCustomError('Proxy prefix URL must start with https:// or http://');
      return;
    }
    setCustomError('');
    const nextId = `custom-src-${Date.now().toString(36)}`;
    onSaveSourceSettings({
      ...sourceSettings,
      proxyPrefix: nextProxy,
      customTemplates: [
        ...sourceSettings.customTemplates,
        {
          id: nextId,
          label: customLabel.trim(),
          moviePattern: customMovieTpl.trim(),
          tvPattern: customTvTpl.trim() || customMovieTpl.trim(),
        },
      ],
    });
    setCustomLabel('');
    setCustomMovieTpl('');
    setCustomTvTpl('');
    setSourceId(nextId);
  };

  const dimOpacity = Math.max(0.25, 1 - (profile.theaterDimLevel || 0) / 100);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-[#05080F] text-slate-100 flex flex-col overflow-y-auto px-4 sm:px-8 lg:px-12 py-4 sm:py-6 lg:py-8"
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${item.title}`}
    >
      <div className="w-full max-w-[1120px] mx-auto flex flex-col gap-4">
      {/* Player Header Bar (dimmable for ambient theater mode) */}
      <div
        className="px-4 sm:px-6 py-3.5 bg-[#0A0F1A] border border-[#1F2D45] rounded-2xl flex flex-wrap items-center justify-between gap-3"
        style={{ opacity: dimOpacity }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 hover:bg-[#162032] text-sm font-medium text-slate-100 flex items-center gap-2 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-semibold text-white truncate">
              {item.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 font-mono tabular-nums truncate">
              {item.type !== 'movie' ? `S${season} E${episode}` : 'Movie'} · Source: {activeSource?.label || 'None'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleNextSource}
            className="min-h-[46px] px-4 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 flex items-center gap-2 whitespace-nowrap"
          >
            <SkipForward className="w-4 h-4" aria-hidden="true" />
            Next source
          </button>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            aria-label="Retry current source"
            className="min-h-[46px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 hover:bg-[#162032] text-sm text-slate-200 flex items-center gap-1.5"
          >
            <RotateCw className="w-4 h-4" aria-hidden="true" />
            Retry
          </button>
          {resolved.rawUrl && (
            <a
              href={resolved.rawUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[46px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 hover:bg-[#162032] text-sm text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              Open in new tab
            </a>
          )}
          <button
            type="button"
            onClick={handleMarkBroken}
            className="min-h-[46px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-rose-400 hover:bg-[#162032] text-sm text-rose-300 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Ban className="w-4 h-4" aria-hidden="true" />
            Mark broken
          </button>
          <button
            type="button"
            onClick={() => onUpdateDimLevel(profile.theaterDimLevel > 0 ? 0 : 65)}
            aria-label="Toggle ambient theater dimmer"
            className={`min-h-[46px] px-3.5 rounded-xl border text-sm flex items-center gap-1.5 ${
              profile.theaterDimLevel > 0
                ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:bg-[#162032]'
            }`}
          >
            <SunMedium className="w-4 h-4" aria-hidden="true" />
            Dim
          </button>
          <button
            type="button"
            onClick={() => {
              const nextBlock = !sourceSettings.blockPopups;
              if (nextBlock && !activeSource?.allowSandbox) {
                const sb = enabledSources.find((s) => s.allowSandbox);
                if (sb) {
                  setSourceId(sb.id);
                  setReloadNonce((n) => n + 1);
                }
              }
              onSaveSourceSettings({
                ...sourceSettings,
                blockPopups: nextBlock,
              });
            }}
            aria-label="Toggle pop-up shield"
            aria-pressed={Boolean(sourceSettings.blockPopups)}
            title="Blocks pop-up ad tabs & redirects. Auto-picks VidPrime, CineSrc, or VidSrc PM when on."
            className={`min-h-[46px] px-3.5 rounded-xl border text-sm flex items-center gap-1.5 whitespace-nowrap ${
              sourceSettings.blockPopups
                ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                : 'bg-[#111827] border-[#1F2D45] text-slate-200 hover:bg-[#162032]'
            }`}
          >
            {sourceSettings.blockPopups ? (
              <Shield className="w-4 h-4 text-emerald-300" aria-hidden="true" />
            ) : (
              <ShieldOff className="w-4 h-4 text-slate-400" aria-hidden="true" />
            )}
            Pop-up shield: {sourceSettings.blockPopups ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
            className="min-h-[46px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400 hover:bg-[#162032] text-sm text-slate-200 flex items-center gap-1.5"
          >
            <Maximize2 className="w-4 h-4" aria-hidden="true" />
            Fullscreen
          </button>
        </div>
      </div>

      {/* Unsandboxed Video Frame Area (cozy 16:9 theater framing with overscan-safe margins) */}
      <div className="relative w-full aspect-video max-h-[68vh] rounded-2xl overflow-hidden border border-[#1F2D45] bg-black flex items-center justify-center shadow-2xl">
        {resolved.url ? (
          <iframe
            key={`${sourceId}-${season}-${episode}-${reloadNonce}-${sourceSettings.blockPopups ? 'shield' : 'open'}`}
            src={resolved.url}
            title={`${item.title} player via ${activeSource?.label || 'source'}`}
            className="w-full h-full border-0"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            referrerPolicy="origin"
            {...(sourceSettings.blockPopups
              ? { sandbox: 'allow-scripts allow-same-origin allow-forms allow-presentation allow-orientation-lock' }
              : {})}
            onLoad={() => {
              setLoadedOnce(true);
              setStalled(false);
            }}
          />
        ) : (
          <div className="p-8 text-center space-y-3 max-w-md">
            <h2 className="font-display text-xl font-semibold text-white">No enabled sources left</h2>
            <p className="text-sm text-slate-400">
              Restore a hidden source below or paste a custom embed URL pattern.
            </p>
            <button
              type="button"
              onClick={() => setShowCustomPanel(true)}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-sm"
            >
              Manage sources
            </button>
          </div>
        )}

        {/* Press-Play-Together Sync Countdown Overlay */}
        {syncRemainingSec !== null && (
          <div className="absolute inset-0 z-20 bg-black/75 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <p className="text-xs font-medium text-cyan-300">Shared room sync timer</p>
            <div className="font-mono text-7xl font-bold text-white tabular-nums">
              {syncRemainingSec === 0 ? 'PLAY' : syncRemainingSec}
            </div>
            <p className="text-sm text-slate-300">
              {syncRemainingSec === 0 ? 'Press play together now!' : 'Get ready to hit play at the same moment.'}
            </p>
            <button
              type="button"
              onClick={onCancelSyncTimer}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-[#162032] border border-[#1F2D45] text-sm text-slate-100 hover:border-cyan-400"
            >
              Dismiss timer
            </button>
          </div>
        )}

        {/* Stall Fallback Banner */}
        {stalled && !loadedOnce && resolved.url && (
          <div className="absolute bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-sm bg-[#111827]/95 border border-amber-400/50 rounded-xl p-4 space-y-2.5 z-10">
            <p className="text-sm font-semibold text-amber-200">This host looks slow to respond</p>
            <p className="text-xs text-slate-300">
              Swap to the next source or open it in a new tab for external ad-blockers.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleNextSource}
                className="min-h-[36px] px-3 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs"
              >
                Next source
              </button>
              <a
                href={resolved.rawUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[36px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-200 text-xs flex items-center"
              >
                Open in new tab
              </a>
              <button
                type="button"
                onClick={() => setStalled(false)}
                className="min-h-[36px] px-2.5 text-xs text-slate-400 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Auto-Next Binge Countdown */}
        {autoNextRemaining !== null && (
          <div className="absolute bottom-4 left-4 bg-[#111827]/95 border border-cyan-400/60 rounded-xl p-4 space-y-2 z-10 max-w-xs">
            <p className="text-sm font-semibold text-white tabular-nums">
              Next episode (E{episode + 1}) in {autoNextRemaining}s
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setAutoNextRemaining(null);
                  setEpisode((ep) => ep + 1);
                }}
                className="min-h-[34px] px-3 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs"
              >
                Play now
              </button>
              <button
                type="button"
                onClick={() => setAutoNextRemaining(null)}
                className="min-h-[34px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-slate-200 text-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls Strip (dimmable) */}
      <div
        className="px-4 sm:px-6 py-4 bg-[#0A0F1A] border border-[#1F2D45] rounded-2xl space-y-4"
        style={{ opacity: dimOpacity }}
      >
        <p className="text-xs text-slate-400">
          Shielded sources (<span className="text-emerald-300 font-medium">VidPrime</span>, <span className="text-emerald-300 font-medium">CineSrc</span>, <span className="text-emerald-300 font-medium">VidSrc PM</span>) allow <span className="text-slate-200 font-medium">Pop-up shield</span> to block mobile ad redirects directly.
        </p>
        {/* Helpful notice when a selected host expects a numeric TMDB ID */}
        {resolved.needsTmdbId && (
          <div className="rounded-lg bg-amber-500/10 border border-amber-400/40 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
            <span>{activeSource?.label} works best with a numeric TMDB ID. Try VidSrc PM, VidSrc CC, 2Embed, or SuperEmbed for IMDb titles.</span>
            <button
              type="button"
              onClick={handleNextSource}
              className="px-2.5 py-1 rounded bg-amber-400/20 hover:bg-amber-400/30 font-medium text-amber-100"
            >
              Switch source
            </button>
          </div>
        )}

        {/* Source Picker Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {enabledSources.map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => {
                  setSourceId(src.id);
                  setReloadNonce((n) => n + 1);
                }}
                title={src.allowSandbox ? `${src.label} — allows pop-up shield / sandboxing` : src.note}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap flex items-center gap-1.5 ${
                  activeSource?.id === src.id
                    ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-300 hover:border-slate-500'
                }`}
              >
                {src.allowSandbox && <Shield className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />}
                {src.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowCustomPanel((s) => !s)}
            className="min-h-[36px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs text-slate-200 flex items-center gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            Custom URL / Proxy
          </button>
        </div>

        {/* Episode Selector + Timestamp Bookmark + Sync Timer + Complete Check-In */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#1F2D45] pt-3">
          <div className="flex flex-wrap items-center gap-3">
            {item.type !== 'movie' && (
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="player-season" className="text-slate-400">S</label>
                <input
                  id="player-season"
                  type="number"
                  min={1}
                  max={50}
                  value={season}
                  onChange={(e) => {
                    const next = Math.max(1, Number(e.target.value) || 1);
                    if (next !== season) {
                      setSeason(next);
                      setEpisode(1);
                    }
                  }}
                  className="w-16 min-h-[36px] px-2 rounded-md bg-[#111827] border border-[#1F2D45] font-mono text-slate-100"
                />
                <label htmlFor="player-episode" className="text-slate-400">E</label>
                <input
                  id="player-episode"
                  type="number"
                  min={1}
                  max={500}
                  value={episode}
                  onChange={(e) => setEpisode(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 min-h-[36px] px-2 rounded-md bg-[#111827] border border-[#1F2D45] font-mono text-slate-100"
                />
                <label className="flex items-center gap-1.5 text-slate-300 ml-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profile.autoNextEnabled}
                    onChange={(e) => onToggleAutoNext(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  Binge auto-next
                </label>
              </div>
            )}

            <div className="flex items-center gap-1.5 text-xs">
              <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <input
                type="text"
                aria-label="Timestamp resume bookmark"
                value={bookmarkInput}
                onChange={(e) => setBookmarkInput(e.target.value)}
                placeholder="MM:SS"
                className="w-20 min-h-[36px] px-2 rounded-md bg-[#111827] border border-[#1F2D45] font-mono text-slate-100"
              />
              <button
                type="button"
                onClick={handleSaveBookmark}
                className="min-h-[36px] px-2.5 rounded-md bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-slate-200"
              >
                Save mark
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onStartSyncTimer(item, season, episode, 10)}
              className="min-h-[36px] px-3 rounded-lg bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/70 text-xs text-slate-200 flex items-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
              Sync play (10s)
            </button>
            <button
              type="button"
              onClick={handleFinishEpisode}
              className="min-h-[36px] px-3.5 rounded-lg bg-emerald-500/15 border border-emerald-400/60 text-emerald-200 text-xs font-medium flex items-center gap-1.5 hover:bg-emerald-500/25"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              Mark finished
            </button>
          </div>
        </div>

        {/* Post-Watch Mood Check-In */}
        {showMoodCheck && (
          <div className="rounded-xl bg-[#111827] border border-cyan-400/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-white">How was {item.title}?</p>
              <p className="text-xs text-slate-400">Quick check-in improves your For You picks and Year in Review.</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onSaveMoodCheckIn(item, m, m === 'Loved it' ? 9 : m === 'Meh' ? 5 : undefined);
                    setShowMoodCheck(false);
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] hover:border-cyan-400 text-xs text-slate-200"
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Custom URL Pattern, Proxy Prefix & Hidden Sources Panel */}
        {showCustomPanel && (
          <div className="rounded-xl bg-[#111827] border border-[#1F2D45] p-4 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="proxy-prefix" className="block text-xs font-medium text-slate-300">
                  Optional proxy / worker prefix URL
                </label>
                <div className="flex gap-2">
                  <input
                    id="proxy-prefix"
                    type="url"
                    value={proxyDraft}
                    onChange={(e) => setProxyDraft(e.target.value)}
                    placeholder="https://your-worker.example/proxy/"
                    className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const nextProxy = proxyDraft.trim();
                      if (nextProxy && !isSafeHttpUrl(nextProxy)) {
                        setCustomError('Proxy prefix URL must start with https:// or http://');
                        return;
                      }
                      setCustomError('');
                      onSaveSourceSettings({ ...sourceSettings, proxyPrefix: nextProxy });
                    }}
                    className="min-h-[38px] px-3 rounded-lg bg-cyan-400 text-slate-950 text-xs font-semibold"
                  >
                    Apply
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">
                  Hidden / marked broken ({sourceSettings.disabledSourceIds.length})
                </span>
                {sourceSettings.disabledSourceIds.length === 0 ? (
                  <p className="text-xs text-slate-500 pt-2">All built-in sources are enabled.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {sourceSettings.disabledSourceIds.map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleRestoreSource(id)}
                        className="min-h-[32px] px-2.5 rounded-md bg-rose-500/10 border border-rose-400/40 text-xs text-rose-200 hover:bg-rose-500/20"
                      >
                        Restore {id}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="grid sm:grid-cols-[1fr_1.4fr_1.4fr_auto] gap-2 items-end border-t border-[#1F2D45] pt-3">
              <div>
                <label htmlFor="tpl-label" className="block text-xs text-slate-400 mb-1">Custom label</label>
                <input
                  id="tpl-label"
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder="My Mirror"
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-xs text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="tpl-movie" className="block text-xs text-slate-400 mb-1">Movie URL pattern</label>
                <input
                  id="tpl-movie"
                  type="text"
                  value={customMovieTpl}
                  onChange={(e) => setCustomMovieTpl(e.target.value)}
                  placeholder="https://example.com/movie/{id}"
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-xs text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="tpl-tv" className="block text-xs text-slate-400 mb-1">TV pattern</label>
                <input
                  id="tpl-tv"
                  type="text"
                  value={customTvTpl}
                  onChange={(e) => setCustomTvTpl(e.target.value)}
                  placeholder="https://example.com/tv/{id}/{season}/{episode}"
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#0A0F1A] border border-[#1F2D45] text-xs text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveCustomTemplate}
                className="min-h-[38px] px-4 rounded-lg bg-cyan-400 text-slate-950 text-xs font-semibold whitespace-nowrap"
              >
                Add source
              </button>
            </div>
            {customError && <p className="text-xs text-rose-400">{customError}</p>}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
