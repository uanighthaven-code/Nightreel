import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import {
  POPUP_SHIELD_SANDBOX,
  buildSourceUrl,
  getEnabledSources,
  getNextSourceId,
  pickBestDefaultSourceId,
} from '../utils/sources';
import type { MediaItem, ProfileItemState, SourceSettings } from '../types';

const MOOD_OPTIONS = ['Loved it', 'Mind-blown', 'Cozy', 'Thrilled', 'Moved', 'Meh'];

interface MobilePlayerProps {
  item: MediaItem;
  initialSeason: number;
  initialEpisode: number;
  itemState?: ProfileItemState;
  sourceSettings: SourceSettings;
  onClose: () => void;
  onOpenFullControls: () => void;
  onRecordPlayback: (item: MediaItem, season: number, episode: number, sourceId: string) => void;
  onMarkEpisodeComplete: (item: MediaItem, season: number, episode: number) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  onSaveMoodCheckIn: (item: MediaItem, mood: string) => void;
}

export function MobilePlayer({
  item,
  initialSeason,
  initialEpisode,
  itemState,
  sourceSettings,
  onClose,
  onOpenFullControls,
  onRecordPlayback,
  onMarkEpisodeComplete,
  onToggleWatchlist,
  onSaveMoodCheckIn,
}: MobilePlayerProps) {
  const [season, setSeason] = useState(initialSeason);
  const [episode, setEpisode] = useState(initialEpisode);
  const [sourceId, setSourceId] = useState(() =>
    pickBestDefaultSourceId(item, sourceSettings, itemState?.lastSourceId)
  );
  const [blockPopups, setBlockPopups] = useState(Boolean(sourceSettings.blockPopups));
  const [reloadNonce, setReloadNonce] = useState(0);
  const [showDrawer, setShowDrawer] = useState(false);

  const enabledSources = useMemo(() => getEnabledSources(sourceSettings), [sourceSettings]);
  const activeSource = useMemo(
    () => enabledSources.find((s) => s.id === sourceId) || enabledSources[0],
    [enabledSources, sourceId]
  );

  const built = useMemo(() => {
    if (!activeSource) return null;
    return buildSourceUrl(activeSource, item, season, episode, sourceSettings.proxyPrefix);
  }, [activeSource, item, season, episode, sourceSettings.proxyPrefix]);

  useEffect(() => {
    if (activeSource) {
      onRecordPlayback(item, season, episode, activeSource.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, season, episode, activeSource?.id]);

  const useSandbox = blockPopups && Boolean(activeSource?.allowSandbox);
  const isSaved = itemState?.status === 'watchlist' || itemState?.status === 'watching';
  const epKey = `${season}-${episode}`;
  const isEpDone = Boolean(itemState?.watchedEpisodes?.[epKey]);

  const switchNextServer = () => {
    const next = getNextSourceId(sourceId, sourceSettings);
    if (next) setSourceId(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${item.title}`}
    >
      {/* Thin floating top bar */}
      <div className="shrink-0 pt-safe px-2.5 h-[56px] bg-gradient-to-b from-black/95 to-black/60 flex items-center justify-between gap-2 border-b border-white/10">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close player"
          className="w-11 h-11 rounded-xl bg-white/10 text-white flex items-center justify-center shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="font-display text-sm font-semibold text-white truncate">{item.title}</p>
          <p className="text-[11px] font-mono text-cyan-300 truncate tabular-nums">
            {item.type !== 'movie' ? `S${season} E${episode} · ` : ''}
            {activeSource?.label || 'Server'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onToggleWatchlist(item)}
          aria-label={isSaved ? 'Remove from Watchlist' : 'Save to Watchlist'}
          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 cursor-pointer ${
            isSaved ? 'bg-cyan-400/20 text-cyan-300' : 'bg-white/10 text-white'
          }`}
        >
          {isSaved ? <Check className="w-5 h-5" aria-hidden="true" /> : <Bookmark className="w-5 h-5" aria-hidden="true" />}
        </button>
      </div>

      {/* Edge-to-edge Video Stage */}
      <div className="flex-1 flex items-center justify-center bg-black relative overflow-hidden">
        {built?.url ? (
          <iframe
            key={`${built.url}-${useSandbox ? 'sb' : 'full'}-${reloadNonce}`}
            src={built.url}
            title={`Play ${item.title}`}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            referrerPolicy="no-referrer"
            sandbox={useSandbox ? POPUP_SHIELD_SANDBOX : undefined}
            className="w-full h-full border-0 bg-black"
          />
        ) : (
          <div className="p-6 text-center space-y-3">
            <p className="text-sm text-slate-200">This server cannot build a link for this title.</p>
            <button
              type="button"
              onClick={switchNextServer}
              className="min-h-[44px] px-5 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              Try Next Server
            </button>
          </div>
        )}
      </div>

      {/* Minimal Bottom Thumb Controls Bar */}
      <div className="shrink-0 pb-safe px-4 py-3 bg-[#0A0F1A]/95 border-t border-[#1F2D45] flex items-center justify-between gap-2.5">
        {item.type !== 'movie' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={episode <= 1}
              onClick={() => setEpisode((e) => Math.max(1, e - 1))}
              aria-label="Previous episode"
              className="w-11 h-11 rounded-xl bg-[#111827] border border-[#1F2D45] text-white disabled:opacity-40 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setEpisode((e) => e + 1)}
              aria-label="Next episode"
              className="w-11 h-11 rounded-xl bg-[#111827] border border-[#1F2D45] text-white flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={switchNextServer}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] text-xs font-medium text-slate-100 cursor-pointer"
          >
            Next server
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowDrawer(true)}
          className="flex-1 max-w-[220px] min-h-[46px] px-5 rounded-full bg-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          Controls
        </button>

        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          aria-label="Reload player"
          className="w-11 h-11 rounded-xl bg-[#111827] border border-[#1F2D45] text-slate-200 flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Slide-up Player Drawer */}
      <BottomSheet
        open={showDrawer}
        title="Player Controls"
        subtitle={`${item.title}${item.type !== 'movie' ? ` · S${season} E${episode}` : ''}`}
        onClose={() => setShowDrawer(false)}
        zIndexClass="z-[60]"
      >
        <div className="space-y-5">
          {/* Server Picker */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Server</span>
              <button
                type="button"
                onClick={switchNextServer}
                className="text-xs font-medium text-cyan-300 cursor-pointer"
              >
                Switch next
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {enabledSources.slice(0, 8).map((src) => {
                const active = src.id === activeSource?.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => setSourceId(src.id)}
                    className={`min-h-[44px] px-3 rounded-xl border text-left text-xs font-semibold cursor-pointer ${
                      active
                        ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                        : 'bg-[#111827] border-[#1F2D45] text-slate-200'
                    }`}
                  >
                    <span className="block truncate">{src.label}</span>
                    <span className="block text-[10px] font-normal text-slate-400 truncate">
                      {src.allowSandbox ? 'Shield supported' : 'Standard embed'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Honest Quality & Shield info */}
          <section className="space-y-2">
            <button
              type="button"
              onClick={() => setBlockPopups((v) => !v)}
              className={`w-full min-h-[46px] px-3.5 rounded-xl border flex items-center justify-between text-xs font-semibold cursor-pointer ${
                blockPopups
                  ? 'bg-emerald-500/12 border-emerald-400/60 text-emerald-200'
                  : 'bg-[#111827] border-[#1F2D45] text-slate-200'
              }`}
            >
              <span className="flex items-center gap-2">
                <Shield className="w-4 h-4" aria-hidden="true" />
                Pop-up shield (sandboxed servers)
              </span>
              <span className="font-mono">{blockPopups ? 'ON' : 'OFF'}</span>
            </button>
            <p className="text-[11px] text-slate-400 leading-relaxed px-1">
              Resolution (1080p / 720p / Auto) is controlled inside the video player’s own gear icon. If a server buffers or looks soft, tap another server above.
            </p>
          </section>

          {/* Episode Controls (TV & Anime) */}
          {item.type !== 'movie' && (
            <section className="space-y-2">
              <span className="text-xs font-medium text-slate-400">Episode</span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (season > 1) {
                      setSeason(season - 1);
                      setEpisode(1);
                    }
                  }}
                  className="min-h-[42px] rounded-xl bg-[#111827] border border-[#1F2D45] text-xs font-medium text-slate-200 cursor-pointer"
                >
                  S{Math.max(1, season - 1)}
                </button>
                <div className="min-h-[42px] rounded-xl bg-[#162032] border border-cyan-400/50 text-xs font-mono font-semibold text-cyan-200 flex items-center justify-center tabular-nums">
                  S{season} · E{episode}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSeason(season + 1);
                    setEpisode(1);
                  }}
                  className="min-h-[42px] rounded-xl bg-[#111827] border border-[#1F2D45] text-xs font-medium text-slate-200 cursor-pointer"
                >
                  S{season + 1}
                </button>
              </div>
              <button
                type="button"
                onClick={() => onMarkEpisodeComplete(item, season, episode)}
                className={`w-full min-h-[44px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                  isEpDone
                    ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                    : 'bg-[#111827] border-[#1F2D45] text-slate-100'
                }`}
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                {isEpDone ? 'Episode marked watched' : 'Mark episode watched'}
              </button>
            </section>
          )}

          {/* Quick Mood Check-in */}
          <section className="space-y-2">
            <span className="text-xs font-medium text-slate-400">How was it?</span>
            <div className="flex flex-wrap gap-1.5">
              {MOOD_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onSaveMoodCheckIn(item, m)}
                  className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                    itemState?.reactionMood === m
                      ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                      : 'bg-[#111827] border-[#1F2D45] text-slate-300'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </section>

          <button
            type="button"
            onClick={() => {
              setShowDrawer(false);
              onOpenFullControls();
            }}
            className="w-full min-h-[46px] rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/60 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            Open full player controls
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
