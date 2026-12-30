import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Info,
  Bookmark,
  Check,
  Home,
  Tv,
  Film,
  Sparkles,
  Clock,
  Shuffle,
  LogOut,
  Search,
  User,
} from 'lucide-react';
import { buildTvRows, stepTvFocus, type TvCategory, type TvFocusState } from '../utils/tvMode';
import { computeEpisodeProgress } from '../utils/stats';
import { playFocusCue } from '../utils/audioCues';
import { makeStoryHook, type Recommendation } from '../utils/recommendations';
import { isSafeHttpUrl } from '../utils/sources';
import type { MediaItem, Profile, ProfileItemState } from '../types';

interface TvModeViewProps {
  profile: Profile;
  catalog: MediaItem[];
  itemStates: Record<string, ProfileItemState>;
  recommendations: Recommendation[];
  suspended?: boolean;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onOpenItem: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  onOpenSearch: () => void;
  onOpenTonightPick: () => void;
  onOpenSwipeDeck: () => void;
  onOpenProfiles: () => void;
  onExitTvMode: () => void;
}

const TILE_WIDTH = 166;
const TILE_GAP = 16;
const TILE_STRIDE = TILE_WIDTH + TILE_GAP;
const ROW_HEIGHT = 322;

const NAV_ITEMS: Array<{ id: TvCategory; label: string; Icon: typeof Home }> = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'upnext', label: 'Up Next', Icon: Clock },
  { id: 'movie', label: 'Movies', Icon: Film },
  { id: 'tv', label: 'TV', Icon: Tv },
  { id: 'anime', label: 'Anime', Icon: Sparkles },
  { id: 'watchlist', label: 'Saved', Icon: Bookmark },
];

const RAIL_SEARCH_IDX = 0;
const RAIL_NAV_OFFSET = 1;
const RAIL_TONIGHT_IDX = RAIL_NAV_OFFSET + NAV_ITEMS.length;
const RAIL_PROFILE_IDX = RAIL_TONIGHT_IDX + 1;
const RAIL_EXIT_IDX = RAIL_PROFILE_IDX + 1;
const TOTAL_RAIL_ITEMS = RAIL_EXIT_IDX + 1;

interface TvPosterTileProps {
  item: MediaItem;
  state?: ProfileItemState;
  focused: boolean;
  showProgress?: boolean;
  rank?: number;
  onHover: () => void;
  onSelect: () => void;
}

const TvPosterTile = memo(function TvPosterTile({
  item,
  state,
  focused,
  showProgress,
  rank,
  onHover,
  onSelect,
}: TvPosterTileProps) {
  const progress =
    showProgress && item.type !== 'movie' && state
      ? computeEpisodeProgress(state, item)
      : null;

  return (
    <button
      type="button"
      onMouseEnter={onHover}
      onFocus={onHover}
      onClick={onSelect}
      style={{ width: `${TILE_WIDTH}px` }}
      aria-label={`${typeof rank === 'number' ? `#${rank} ` : ''}${item.title} (${item.year})`}
      className={`tv-tile shrink-0 text-left rounded-xl overflow-hidden bg-[#111827] border-2 focus:outline-none ${
        focused
          ? 'tv-tile-focused border-cyan-400 shadow-[0_0_0_3px_rgba(34,211,238,0.28)]'
          : 'border-[#1F2D45]/80 opacity-85 hover:opacity-100'
      }`}
    >
      <div className="relative aspect-[2/3] w-full bg-[#0D1322] overflow-hidden">
        {item.posterUrl ? (
          <img
            src={item.posterUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center p-3 text-center text-xs text-slate-400 font-display">
            {item.title}
          </div>
        )}
        {typeof rank === 'number' && rank > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-2 left-2 min-w-[28px] h-7 px-1.5 rounded-lg bg-[#070B14]/88 border border-cyan-400/60 text-cyan-300 font-display font-bold text-sm tabular-nums flex items-center justify-center"
          >
            {rank}
          </span>
        )}
        {state?.status === 'completed' && (
          <span
            aria-label="Watched"
            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center"
          >
            <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
          </span>
        )}
        {progress && progress.total > 0 && progress.watched > 0 && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent px-2 pt-5 pb-2 space-y-1">
            <div className="flex justify-between text-[10px] font-mono text-slate-200 tabular-nums">
              <span>{progress.watched}/{progress.total}</span>
              <span className="text-cyan-300">{progress.percent}%</span>
            </div>
            <div className="h-1 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-cyan-400"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </button>
  );
});

export function TvModeView({
  profile,
  catalog,
  itemStates,
  recommendations,
  suspended = false,
  onPlayItem,
  onOpenItem,
  onToggleWatchlist,
  onOpenSearch,
  onOpenTonightPick,
  onOpenSwipeDeck,
  onOpenProfiles,
  onExitTvMode,
}: TvModeViewProps) {
  const [category, setCategory] = useState<TvCategory>('home');
  const [focus, setFocus] = useState<TvFocusState>({ row: 0, col: 0, rowCols: {} });
  const [zone, setZone] = useState<'grid' | 'hero' | 'top' | 'rail'>('grid');
  const [railIdx, setRailIdx] = useState(RAIL_NAV_OFFSET);
  const [heroIdx, setHeroIdx] = useState(0);
  const [railExpanded, setRailExpanded] = useState(false);
  const wheelLockRef = useRef(0);
  const lastPadMoveRef = useRef(0);
  const lastPadBtnRef = useRef<Record<string, boolean>>({});
  const audioOn = Boolean(profile.audioCuesEnabled);

  const rows = useMemo(
    () => buildTvRows(catalog, itemStates, recommendations, category),
    [catalog, itemStates, recommendations, category]
  );

  const rowLengths = useMemo(() => rows.map((r) => r.items.length), [rows]);

  // Keep focus clamped whenever rows change
  useEffect(() => {
    setFocus((prev) => {
      if (rows.length === 0) return { row: 0, col: 0, rowCols: {} };
      const nextRow = Math.min(prev.row, rows.length - 1);
      const nextCol = Math.min(prev.col, Math.max(0, rows[nextRow].items.length - 1));
      if (nextRow === prev.row && nextCol === prev.col) return prev;
      return { ...prev, row: nextRow, col: nextCol };
    });
  }, [rows]);

  const activeRow = rows[Math.min(focus.row, Math.max(0, rows.length - 1))];
  const featuredItem = activeRow?.items[Math.min(focus.col, Math.max(0, (activeRow?.items.length || 1) - 1))] || null;
  const featuredState = featuredItem ? itemStates[featuredItem.id] : undefined;
  const featuredProgress =
    featuredItem && featuredItem.type !== 'movie' && featuredState
      ? computeEpisodeProgress(featuredState, featuredItem)
      : null;

  const activateRailItem = useCallback(
    (idx: number) => {
      playFocusCue('select', audioOn);
      if (idx === RAIL_SEARCH_IDX) {
        setRailExpanded(false);
        setZone('grid');
        onOpenSearch();
      } else if (idx >= RAIL_NAV_OFFSET && idx < RAIL_TONIGHT_IDX) {
        setCategory(NAV_ITEMS[idx - RAIL_NAV_OFFSET].id);
        setFocus({ row: 0, col: 0, rowCols: {} });
        setZone('grid');
        setRailExpanded(false);
      } else if (idx === RAIL_TONIGHT_IDX) {
        setRailExpanded(false);
        setZone('grid');
        onOpenTonightPick();
      } else if (idx === RAIL_PROFILE_IDX) {
        setRailExpanded(false);
        setZone('grid');
        onOpenProfiles();
      } else {
        onExitTvMode();
      }
    },
    [audioOn, onOpenSearch, onOpenTonightPick, onOpenProfiles, onExitTvMode]
  );

  const activateHeroItem = useCallback(
    (idx: number) => {
      if (!featuredItem) return;
      playFocusCue('select', audioOn);
      if (idx === 0) {
        onPlayItem(featuredItem, featuredState?.lastSeason || 1, featuredState?.lastEpisode || 1);
      } else if (idx === 1) {
        onOpenItem(featuredItem);
      } else {
        onToggleWatchlist(featuredItem);
      }
    },
    [featuredItem, featuredState, audioOn, onPlayItem, onOpenItem, onToggleWatchlist]
  );

  const moveFocus = useCallback(
    (dir: 'up' | 'down' | 'left' | 'right') => {
      if (zone === 'rail') {
        if (dir === 'up') {
          setRailIdx((i) => Math.max(0, i - 1));
          playFocusCue('tick', audioOn);
        } else if (dir === 'down') {
          setRailIdx((i) => Math.min(TOTAL_RAIL_ITEMS - 1, i + 1));
          playFocusCue('tick', audioOn);
        } else if (dir === 'right') {
          setRailExpanded(false);
          setZone(rows.length > 0 ? 'grid' : 'hero');
          playFocusCue('tick', audioOn);
        }
        return;
      }

      if (zone === 'top') {
        if (dir === 'left') {
          setZone('rail');
          setRailExpanded(true);
          setRailIdx(RAIL_SEARCH_IDX);
          playFocusCue('tick', audioOn);
        } else if (dir === 'down') {
          setZone(featuredItem ? 'hero' : 'grid');
          playFocusCue('tick', audioOn);
        }
        return;
      }

      if (zone === 'hero') {
        if (dir === 'left') {
          if (heroIdx === 0) {
            setZone('rail');
            setRailExpanded(true);
            const catIdx = NAV_ITEMS.findIndex((n) => n.id === category);
            setRailIdx(RAIL_NAV_OFFSET + Math.max(0, catIdx));
          } else {
            setHeroIdx((i) => i - 1);
          }
          playFocusCue('tick', audioOn);
        } else if (dir === 'right') {
          if (heroIdx < 2) {
            setHeroIdx((i) => i + 1);
            playFocusCue('tick', audioOn);
          }
        } else if (dir === 'up') {
          setZone('top');
          playFocusCue('tick', audioOn);
        } else if (dir === 'down' && rows.length > 0) {
          setZone('grid');
          playFocusCue('tick', audioOn);
        }
        return;
      }

      // zone === 'grid'
      if (rowLengths.length === 0) {
        if (dir === 'left') {
          setZone('rail');
          setRailExpanded(true);
        } else if (dir === 'up') {
          setZone('top');
        }
        return;
      }

      if (dir === 'up' && focus.row === 0 && featuredItem) {
        setZone('hero');
        setHeroIdx(0);
        playFocusCue('tick', audioOn);
        return;
      }

      if (dir === 'left' && focus.col === 0) {
        setZone('rail');
        setRailExpanded(true);
        const catIdx = NAV_ITEMS.findIndex((n) => n.id === category);
        setRailIdx(RAIL_NAV_OFFSET + Math.max(0, catIdx));
        playFocusCue('tick', audioOn);
        return;
      }

      setFocus((prev) => {
        const next = stepTvFocus(prev, dir, rowLengths);
        if (next.row !== prev.row || next.col !== prev.col) {
          playFocusCue('tick', audioOn);
        }
        return next;
      });
    },
    [zone, heroIdx, category, focus.row, focus.col, featuredItem, rows.length, rowLengths, audioOn]
  );

  // Deterministic keyboard navigation across all 3 zones (zero cursor required!)
  useEffect(() => {
    if (suspended) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveFocus('right');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveFocus('left');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveFocus('down');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocus('up');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (zone === 'rail') {
          activateRailItem(railIdx);
        } else if (zone === 'top') {
          playFocusCue('select', audioOn);
          onOpenSearch();
        } else if (zone === 'hero') {
          activateHeroItem(heroIdx);
        } else if (featuredItem) {
          playFocusCue('select', audioOn);
          if (e.shiftKey || e.key === ' ') {
            onPlayItem(featuredItem, featuredState?.lastSeason || 1, featuredState?.lastEpisode || 1);
          } else {
            onOpenItem(featuredItem);
          }
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        if (zone !== 'rail') {
          setZone('rail');
          setRailExpanded(true);
          const catIdx = NAV_ITEMS.findIndex((n) => n.id === category);
          setRailIdx(RAIL_NAV_OFFSET + Math.max(0, catIdx));
          playFocusCue('back', audioOn);
        } else {
          setRailExpanded(false);
          setZone('grid');
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        playFocusCue('back', audioOn);
        onExitTvMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    suspended,
    moveFocus,
    zone,
    railIdx,
    heroIdx,
    category,
    activateRailItem,
    activateHeroItem,
    featuredItem,
    featuredState,
    onOpenSearch,
    onPlayItem,
    onOpenItem,
    onExitTvMode,
    audioOn,
  ]);

  // Xbox Series S / Gamepad deterministic O(1) polling inside TV Mode
  useEffect(() => {
    if (suspended || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    // Snapshot held buttons when resuming so holding B to exit a player never exits TV Mode
    const initialPad = navigator.getGamepads().find((p) => p && p.connected);
    lastPadBtnRef.current = {
      a: Boolean(initialPad?.buttons[0]?.pressed),
      b: Boolean(initialPad?.buttons[1]?.pressed),
      x: Boolean(initialPad?.buttons[2]?.pressed),
    };
    let raf = 0;
    const tick = () => {
      const pad = navigator.getGamepads().find((p) => p && p.connected);
      if (pad) {
        const now = performance.now();
        const ax = pad.axes[0] || 0;
        const ay = pad.axes[1] || 0;
        const dir: 'up' | 'down' | 'left' | 'right' | null =
          pad.buttons[12]?.pressed || ay < -0.6
            ? 'up'
            : pad.buttons[13]?.pressed || ay > 0.6
            ? 'down'
            : pad.buttons[14]?.pressed || ax < -0.6
            ? 'left'
            : pad.buttons[15]?.pressed || ax > 0.6
            ? 'right'
            : null;

        if (dir && now - lastPadMoveRef.current > 165) {
          lastPadMoveRef.current = now;
          moveFocus(dir);
        }

        const aPressed = Boolean(pad.buttons[0]?.pressed);
        if (aPressed && !lastPadBtnRef.current.a) {
          if (zone === 'rail') {
            activateRailItem(railIdx);
          } else if (zone === 'top') {
            playFocusCue('select', audioOn);
            onOpenSearch();
          } else if (zone === 'hero') {
            activateHeroItem(heroIdx);
          } else if (featuredItem) {
            playFocusCue('select', audioOn);
            onPlayItem(featuredItem, featuredState?.lastSeason || 1, featuredState?.lastEpisode || 1);
          }
        }
        lastPadBtnRef.current.a = aPressed;

        const xPressed = Boolean(pad.buttons[2]?.pressed);
        if (xPressed && !lastPadBtnRef.current.x && featuredItem) {
          playFocusCue('select', audioOn);
          onOpenItem(featuredItem);
        }
        lastPadBtnRef.current.x = xPressed;

        const bPressed = Boolean(pad.buttons[1]?.pressed);
        if (bPressed && !lastPadBtnRef.current.b) {
          if (zone === 'rail') {
            playFocusCue('back', audioOn);
            onExitTvMode();
          } else {
            setZone('rail');
            setRailExpanded(true);
            const catIdx = NAV_ITEMS.findIndex((n) => n.id === category);
            setRailIdx(RAIL_NAV_OFFSET + Math.max(0, catIdx));
            playFocusCue('back', audioOn);
          }
        }
        lastPadBtnRef.current.b = bPressed;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [
    suspended,
    moveFocus,
    zone,
    railIdx,
    heroIdx,
    category,
    activateRailItem,
    activateHeroItem,
    featuredItem,
    featuredState,
    onOpenSearch,
    onPlayItem,
    onOpenItem,
    onExitTvMode,
    audioOn,
  ]);

  // Smooth mouse-wheel / Magic Remote wheel row navigation
  const handleWheel = (e: React.WheelEvent) => {
    const now = performance.now();
    if (now - wheelLockRef.current < 160) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 12) {
      wheelLockRef.current = now;
      moveFocus(e.deltaX > 0 ? 'right' : 'left');
    } else if (Math.abs(e.deltaY) > 18) {
      wheelLockRef.current = now;
      moveFocus(e.deltaY > 0 ? 'down' : 'up');
    }
  };

  const verticalShiftPx = Math.max(0, focus.row) * ROW_HEIGHT;
  const heroBackdrop = featuredItem?.backdropUrl || featuredItem?.posterUrl;
  const inWatchlist = featuredState?.status === 'watchlist' || featuredState?.status === 'watching';

  return (
    <div
      onWheel={handleWheel}
      className="fixed inset-0 z-20 bg-[#070B14] text-slate-100 overflow-hidden select-none"
      role="region"
      aria-label="NightReel TV Mode"
    >
      {/* Live Spotlight Backdrop (pure GPU opacity, no expensive blur filter) */}
      <div className="absolute inset-0 pointer-events-none">
        {heroBackdrop && (
          <img
            key={heroBackdrop}
            src={heroBackdrop}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute right-0 top-0 w-[78%] h-[68%] object-cover object-top opacity-45 transition-opacity duration-300"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#070B14] via-[#070B14]/88 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/55 to-transparent" />
      </div>

      {/* Slim Left Icon Rail (overlay expansion prevents ANY row layout reflow) */}
      <aside
        onMouseEnter={() => setRailExpanded(true)}
        onMouseLeave={() => setRailExpanded(false)}
        aria-label="TV Mode navigation"
        className={`absolute left-0 top-0 bottom-0 z-30 flex flex-col justify-between py-6 px-3.5 transition-[width,background-color] duration-200 ${
          railExpanded
            ? 'w-[216px] bg-[#070B14]/95 border-r border-[#1F2D45]'
            : 'w-[76px] bg-gradient-to-r from-[#070B14]/95 to-transparent'
        }`}
      >
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 h-10 overflow-hidden">
            <span className="w-8 h-8 rounded-lg bg-cyan-400 text-slate-950 font-display font-bold text-base flex items-center justify-center shrink-0">
              N
            </span>
            {railExpanded && (
              <span className="font-display text-lg font-bold text-white whitespace-nowrap">NightReel TV</span>
            )}
          </div>

          <nav className="space-y-1.5">
            <button
              type="button"
              onMouseEnter={() => {
                setRailIdx(RAIL_SEARCH_IDX);
                setZone('rail');
              }}
              onClick={() => activateRailItem(RAIL_SEARCH_IDX)}
              aria-label="Search"
              className={`w-full min-h-[46px] px-2.5 rounded-xl flex items-center gap-3.5 overflow-hidden whitespace-nowrap cursor-pointer transition-transform ${
                zone === 'rail' && railIdx === RAIL_SEARCH_IDX
                  ? 'bg-cyan-400 text-slate-950 font-semibold ring-[3px] ring-white scale-[1.03]'
                  : 'text-cyan-200 border border-cyan-400/25 bg-cyan-400/10 hover:bg-cyan-400/20'
              }`}
            >
              <Search className="w-5 h-5 shrink-0" aria-hidden="true" />
              {railExpanded && <span className="text-sm font-medium">Search</span>}
            </button>

            {NAV_ITEMS.map(({ id, label, Icon }, i) => {
              const idx = RAIL_NAV_OFFSET + i;
              const active = category === id;
              const isFocused = zone === 'rail' && railIdx === idx;
              return (
                <button
                  key={id}
                  type="button"
                  onMouseEnter={() => {
                    setRailIdx(idx);
                    setZone('rail');
                  }}
                  onClick={() => activateRailItem(idx)}
                  aria-label={label}
                  className={`w-full min-h-[46px] px-2.5 rounded-xl flex items-center gap-3.5 overflow-hidden whitespace-nowrap cursor-pointer transition-transform ${
                    isFocused
                      ? 'bg-cyan-400 text-slate-950 font-semibold ring-[3px] ring-white scale-[1.03]'
                      : active
                        ? 'bg-cyan-400/18 text-cyan-300 border border-cyan-400/40'
                        : 'text-slate-400 border border-transparent hover:text-white hover:bg-[#162032]/80'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                  {railExpanded && <span className="text-sm font-medium">{label}</span>}
                </button>
              );
            })}

            <button
              type="button"
              onMouseEnter={() => {
                setRailIdx(RAIL_TONIGHT_IDX);
                setZone('rail');
              }}
              onClick={() => activateRailItem(RAIL_TONIGHT_IDX)}
              aria-label="Tonight's Pick"
              className={`w-full min-h-[46px] px-2.5 rounded-xl flex items-center gap-3.5 overflow-hidden whitespace-nowrap cursor-pointer transition-transform ${
                zone === 'rail' && railIdx === RAIL_TONIGHT_IDX
                  ? 'bg-cyan-400 text-slate-950 font-semibold ring-[3px] ring-white scale-[1.03]'
                  : 'text-slate-400 border border-transparent hover:text-white hover:bg-[#162032]/80'
              }`}
            >
              <Shuffle className="w-5 h-5 shrink-0" aria-hidden="true" />
              {railExpanded && <span className="text-sm font-medium">Tonight&apos;s Pick</span>}
            </button>
          </nav>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            onMouseEnter={() => {
              setRailIdx(RAIL_PROFILE_IDX);
              setZone('rail');
            }}
            onClick={() => activateRailItem(RAIL_PROFILE_IDX)}
            aria-label={`Profile: ${profile.name}`}
            className={`w-full min-h-[46px] px-2.5 rounded-xl flex items-center gap-3.5 overflow-hidden whitespace-nowrap cursor-pointer transition-transform ${
              zone === 'rail' && railIdx === RAIL_PROFILE_IDX
                ? 'bg-cyan-400 text-slate-950 font-semibold ring-[3px] ring-white scale-[1.03]'
                : 'text-slate-300 hover:bg-[#162032]/80'
            }`}
          >
            <span
              className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold text-slate-950 shrink-0"
              style={{ backgroundColor: profile.avatarColor }}
              aria-hidden="true"
            >
              {profile.avatarGlyph || <User className="w-3.5 h-3.5" />}
            </span>
            {railExpanded && <span className="text-sm font-medium truncate">{profile.name}</span>}
          </button>

          <button
            type="button"
            onMouseEnter={() => {
              setRailIdx(RAIL_EXIT_IDX);
              setZone('rail');
            }}
            onClick={() => activateRailItem(RAIL_EXIT_IDX)}
            aria-label="Exit TV Mode"
            className={`w-full min-h-[46px] px-2.5 rounded-xl flex items-center gap-3.5 overflow-hidden whitespace-nowrap cursor-pointer transition-transform ${
              zone === 'rail' && railIdx === RAIL_EXIT_IDX
                ? 'bg-cyan-400 text-slate-950 font-semibold ring-[3px] ring-white scale-[1.03]'
                : 'text-slate-400 hover:text-cyan-300 hover:bg-[#162032]/80'
            }`}
          >
            <LogOut className="w-5 h-5 shrink-0" aria-hidden="true" />
            {railExpanded && <span className="text-sm font-medium">Exit TV Mode</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Stage (overscan-safe padding) */}
      <div className="relative z-10 h-full pl-[96px] sm:pl-[108px] pr-6 sm:pr-12 pt-7 sm:pt-9 flex flex-col">
        {/* Top-Right Search & Swipe Deck Triggers */}
        <div className="absolute top-6 right-6 sm:right-12 z-20 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              playFocusCue('select', audioOn);
              onOpenSwipeDeck();
            }}
            aria-label="Open Swipe Picks deck"
            className="min-h-[46px] px-4 rounded-full border border-cyan-400/45 bg-cyan-400/15 hover:bg-cyan-400 text-cyan-200 hover:text-slate-950 text-sm font-semibold flex items-center gap-2 backdrop-blur-sm cursor-pointer transition-colors focus:outline-none"
          >
            <Shuffle className="w-4 h-4" aria-hidden="true" />
            <span>Swipe Picks</span>
          </button>
          <button
            type="button"
            onMouseEnter={() => setZone('top')}
            onClick={() => {
              playFocusCue('select', audioOn);
              onOpenSearch();
            }}
            aria-label="Search titles"
            className={`min-h-[46px] px-5 rounded-full border text-sm font-semibold flex items-center gap-2.5 backdrop-blur-sm cursor-pointer transition-transform focus:outline-none ${
              zone === 'top'
                ? 'bg-cyan-400 border-white text-slate-950 ring-[3px] ring-white scale-[1.05]'
                : 'bg-[#0D1322]/85 border-[#2A3B59] text-slate-100 hover:border-cyan-400 hover:text-cyan-200'
            }`}
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>Search</span>
            <span
              className={`hidden sm:inline font-mono text-[11px] px-1.5 py-0.5 rounded ${
                zone === 'top' ? 'bg-slate-950/15 text-slate-950' : 'bg-white/10 text-slate-300'
              }`}
            >
              /
            </span>
          </button>
        </div>

        {/* Top Live Spotlight Billboard */}
        <section className="shrink-0 h-[40vh] min-h-[250px] max-h-[340px] flex flex-col justify-end pb-5 max-w-2xl">
          {featuredItem ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-cyan-300 tabular-nums">
                <span className="px-2 py-0.5 rounded bg-cyan-400/15 border border-cyan-400/40 font-semibold">
                  {featuredItem.type.toUpperCase()}
                </span>
                <span>{featuredItem.year}</span>
                {featuredItem.rating > 0 && <span>· {featuredItem.rating.toFixed(1)} / 10</span>}
                {featuredItem.runtimeMin > 0 && <span>· {featuredItem.runtimeMin} min</span>}
                {featuredItem.genres.slice(0, 2).length > 0 && (
                  <span className="text-slate-300 font-sans">· {featuredItem.genres.slice(0, 2).join(', ')}</span>
                )}
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-bold text-white leading-[1.06] line-clamp-2">
                {featuredItem.title}
              </h1>

              {featuredItem.overview && (
                <p className="text-sm sm:text-[15px] text-slate-300 line-clamp-2 leading-relaxed max-w-xl">
                  {makeStoryHook(featuredItem.overview, 145) || featuredItem.overview}
                </p>
              )}
              {featuredItem.trailerUrl && isSafeHttpUrl(featuredItem.trailerUrl) && (
                <p className="text-xs text-cyan-300/90 font-medium">
                  Trailer available in Details
                </p>
              )}

              {featuredProgress && featuredProgress.total > 0 && featuredProgress.watched > 0 && (
                <div className="max-w-xs space-y-1">
                  <div className="flex justify-between text-xs font-mono text-slate-300 tabular-nums">
                    <span>{featuredProgress.watched} / {featuredProgress.total} eps watched</span>
                    <span className="text-cyan-300">{featuredProgress.percent}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-cyan-400"
                      style={{ width: `${featuredProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onMouseEnter={() => {
                    setZone('hero');
                    setHeroIdx(0);
                  }}
                  onClick={() => activateHeroItem(0)}
                  className={`min-h-[48px] px-7 py-2.5 rounded-xl bg-white text-slate-950 font-semibold text-sm hover:bg-cyan-200 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-transform focus:outline-none ${
                    zone === 'hero' && heroIdx === 0
                      ? 'ring-[3px] ring-cyan-400 ring-offset-2 ring-offset-black scale-[1.05]'
                      : ''
                  }`}
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  {featuredState?.status === 'watching' && featuredItem.type !== 'movie'
                    ? `Resume S${featuredState.lastSeason || 1} E${featuredState.lastEpisode || 1}`
                    : 'Play'}
                </button>
                <button
                  type="button"
                  onMouseEnter={() => {
                    setZone('hero');
                    setHeroIdx(1);
                  }}
                  onClick={() => activateHeroItem(1)}
                  className={`min-h-[48px] px-5 py-2.5 rounded-xl bg-[#162032]/90 border border-[#2A3B59] text-slate-100 font-medium text-sm hover:border-cyan-400 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-transform focus:outline-none ${
                    zone === 'hero' && heroIdx === 1
                      ? 'ring-[3px] ring-cyan-400 ring-offset-2 ring-offset-black border-cyan-400 scale-[1.05]'
                      : ''
                  }`}
                >
                  <Info className="w-4 h-4" aria-hidden="true" />
                  Details &amp; Guides
                </button>
                <button
                  type="button"
                  onMouseEnter={() => {
                    setZone('hero');
                    setHeroIdx(2);
                  }}
                  onClick={() => activateHeroItem(2)}
                  className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center gap-2 whitespace-nowrap cursor-pointer transition-transform focus:outline-none ${
                    inWatchlist
                      ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                      : 'bg-[#111827]/85 border-[#2A3B59] text-slate-200 hover:border-cyan-400'
                  } ${
                    zone === 'hero' && heroIdx === 2
                      ? 'ring-[3px] ring-cyan-400 ring-offset-2 ring-offset-black scale-[1.05]'
                      : ''
                  }`}
                >
                  {inWatchlist ? <Check className="w-4 h-4" aria-hidden="true" /> : <Bookmark className="w-4 h-4" aria-hidden="true" />}
                  {inWatchlist ? 'Saved' : 'Watchlist'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <h1 className="font-display text-3xl font-bold text-white">No titles in this shelf yet</h1>
              <p className="text-sm text-slate-400">Pick another category from the left bar or save a few titles first.</p>
            </div>
          )}
        </section>

        {/* GPU-Composited Vertical Row Stack */}
        <section className="relative flex-1 overflow-hidden pt-3" aria-label="TV catalog shelves">
          <div
            className="tv-track"
            style={{ transform: `translate3d(0, -${verticalShiftPx}px, 0)` }}
          >
            {rows.map((row, rIdx) => {
              const isRowActive = rIdx === focus.row;
              const isPastRow = rIdx < focus.row;
              const colIdx = isRowActive ? focus.col : focus.rowCols[rIdx] || 0;
              const anchorCol = Math.max(0, colIdx - 1);
              const shiftX = Math.max(0, anchorCol * TILE_STRIDE);

              return (
                <div
                  key={row.id}
                  style={{ height: `${ROW_HEIGHT}px` }}
                  className={`transition-opacity duration-200 ${
                    isPastRow ? 'opacity-0 pointer-events-none' : isRowActive ? 'opacity-100' : 'opacity-65'
                  }`}
                >
                  <div className="flex items-baseline justify-between mb-3 pr-2">
                    <h2 className="font-display text-lg font-semibold text-white tracking-tight">
                      {row.title}
                    </h2>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {row.items.length}
                    </span>
                  </div>

                  <div className="overflow-visible pt-2 pb-4 pl-2">
                    <div
                      className="tv-track flex items-start"
                      style={{
                        gap: `${TILE_GAP}px`,
                        transform: `translate3d(-${shiftX}px, 0, 0)`,
                      }}
                    >
                      {row.items.map((item, cIdx) => {
                        const isTileFocused = zone === 'grid' && isRowActive && cIdx === focus.col;
                        return (
                          <TvPosterTile
                            key={`${row.id}-${item.id}`}
                            item={item}
                            state={itemStates[item.id]}
                            focused={isTileFocused}
                            showProgress={row.showProgress}
                            rank={row.ranked ? cIdx + 1 : undefined}
                            onHover={() => {
                              setZone('grid');
                              setFocus((prev) =>
                                prev.row === rIdx && prev.col === cIdx
                                  ? prev
                                  : { row: rIdx, col: cIdx, rowCols: { ...prev.rowCols, [rIdx]: cIdx } }
                              );
                            }}
                            onSelect={() => {
                              setZone('grid');
                              if (isTileFocused) {
                                onOpenItem(item);
                              } else {
                                setFocus((prev) => ({
                                  row: rIdx,
                                  col: cIdx,
                                  rowCols: { ...prev.rowCols, [rIdx]: cIdx },
                                }));
                              }
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Subtle Remote Hint Strip */}
        <div className="shrink-0 h-9 flex items-center justify-between text-[11px] text-slate-500 border-t border-white/5">
          <span>Arrows / D-pad everywhere · Left for menu · Up for Search · / Search · Enter to open · Space to play</span>
          <button
            type="button"
            onClick={onExitTvMode}
            className="text-slate-400 hover:text-cyan-300 font-medium"
          >
            Exit TV Mode
          </button>
        </div>
      </div>
    </div>
  );
}
