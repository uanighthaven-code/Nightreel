import { useMemo, useState } from 'react';
import { Bookmark, Check, Play, RefreshCw, Shuffle } from 'lucide-react';
import { MediaPoster } from './MediaPoster';
import { PhonePosterCard } from './PhonePosterCard';
import { MOOD_PRESETS, type MoodPresetId } from '../utils/filters';
import type { Recommendation } from '../utils/recommendations';
import type { MediaItem, NavTab, Profile, ProfileItemState } from '../types';

interface PhoneHomeViewProps {
  profile: Profile;
  itemStates: Record<string, ProfileItemState>;
  catalog: MediaItem[];
  recommendations: Recommendation[];
  loadingCatalog: boolean;
  onOpenItem: (item: MediaItem) => void;
  onResumeLastPlayed: () => void;
  onPlayItem: (item: MediaItem, season?: number, episode?: number) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  onRefreshForYou: () => void;
  onOpenTonightPick: () => void;
  onNavigate: (tab: NavTab) => void;
  onBrowseMood: (mood: MoodPresetId) => void;
}

export function PhoneHomeView({
  profile,
  itemStates,
  catalog,
  recommendations,
  loadingCatalog,
  onOpenItem,
  onResumeLastPlayed,
  onPlayItem,
  onToggleWatchlist,
  onRefreshForYou,
  onOpenTonightPick,
  onNavigate,
  onBrowseMood,
}: PhoneHomeViewProps) {
  const [heroIdx, setHeroIdx] = useState(0);

  const heroPool = useMemo(() => {
    const recItems = recommendations.map((r) => r.item).filter((it) => Boolean(it.posterUrl));
    const source = recItems.length >= 3 ? recItems : catalog.filter((it) => Boolean(it.posterUrl));
    return source.slice(0, 5);
  }, [recommendations, catalog]);

  const hero = heroPool[heroIdx % Math.max(1, heroPool.length)] || catalog[0] || null;
  const heroSaved = hero
    ? itemStates[hero.id]?.status === 'watchlist' || itemStates[hero.id]?.status === 'watching'
    : false;

  const pickedGrid = useMemo(() => {
    const list = recommendations.length > 0 ? recommendations.map((r) => r.item) : catalog;
    return list.slice(0, 12);
  }, [recommendations, catalog]);

  const trendingGrid = useMemo(() => {
    const pickedIds = new Set(pickedGrid.map((x) => x.id));
    return catalog.filter((c) => !pickedIds.has(c.id)).slice(0, 12);
  }, [catalog, pickedGrid]);

  const lp = profile.lastPlayed;

  return (
    <div className="space-y-5">
      {/* Compact Hero Spotlight */}
      {loadingCatalog && !hero ? (
        <div className="aspect-[16/10] w-full rounded-2xl bg-[#111827] animate-pulse" />
      ) : hero ? (
        <section className="relative overflow-hidden rounded-2xl border border-[#1F2D45] bg-[#111827]">
          <button
            type="button"
            onClick={() => onOpenItem(hero)}
            aria-label={`Open details for ${hero.title}`}
            className="block w-full aspect-[16/10] relative overflow-hidden cursor-pointer text-left"
          >
            {hero.backdropUrl || hero.posterUrl ? (
              <img
                src={hero.backdropUrl || hero.posterUrl}
                alt={hero.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#162032] to-[#0A0F1A]" />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#0A0F1A] via-[#0A0F1A]/45 to-transparent"
            />
            <div className="absolute inset-x-0 bottom-0 p-3.5 space-y-1">
              <p className="text-[11px] font-mono text-cyan-300 tabular-nums">
                {hero.type.toUpperCase()}
                {hero.year > 0 ? ` · ${hero.year}` : ''}
                {hero.rating > 0 ? ` · ${hero.rating.toFixed(1)}` : ''}
              </p>
              <h1 className="font-display text-2xl font-bold text-white leading-tight line-clamp-2">
                {hero.title}
              </h1>
            </div>
          </button>

          <div className="px-3.5 pb-3.5 pt-2 bg-[#0A0F1A] flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPlayItem(hero, itemStates[hero.id]?.lastSeason || 1, itemStates[hero.id]?.lastEpisode || 1)}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              Play Now
            </button>
            <button
              type="button"
              onClick={() => onToggleWatchlist(hero)}
              aria-label={heroSaved ? 'Remove from Watchlist' : 'Save to Watchlist'}
              className={`min-h-[46px] px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                heroSaved
                  ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                  : 'bg-[#111827] border-[#1F2D45] text-slate-100'
              }`}
            >
              {heroSaved ? <Check className="w-4 h-4" aria-hidden="true" /> : <Bookmark className="w-4 h-4" aria-hidden="true" />}
              <span>{heroSaved ? 'Saved' : 'Save'}</span>
            </button>
          </div>

          {heroPool.length > 1 && (
            <div className="absolute top-3 right-3 flex items-center gap-1">
              {heroPool.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setHeroIdx(idx)}
                  aria-label={`Spotlight ${idx + 1}: ${item.title}`}
                  className="min-w-[20px] min-h-[28px] flex items-center justify-center cursor-pointer"
                >
                  <span
                    className={`h-1.5 rounded-full transition-all ${
                      idx === heroIdx % heroPool.length ? 'w-4 bg-cyan-400' : 'w-1.5 bg-white/45'
                    }`}
                  />
                </button>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Slim Continue Watching Strip */}
      {lp && (
        <button
          type="button"
          onClick={onResumeLastPlayed}
          className="w-full p-2.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/60 flex items-center gap-3 text-left cursor-pointer"
        >
          <div className="w-11 shrink-0">
            <MediaPoster src={lp.posterUrl} alt={lp.title} type={lp.type} aspectClass="aspect-[2/3]" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-[11px] font-medium text-cyan-300">Continue Watching</p>
            <p className="text-sm font-semibold text-white truncate">{lp.title}</p>
            {lp.type !== 'movie' && (
              <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                Season {lp.season || 1} · Episode {lp.episode || 1}
              </p>
            )}
          </div>
          <span className="w-11 h-11 rounded-xl bg-cyan-400 text-slate-950 flex items-center justify-center shrink-0">
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
          </span>
        </button>
      )}

      {/* Quick Mood Row */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-white">Browse by mood</h2>
          <button
            type="button"
            onClick={onOpenTonightPick}
            className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-cyan-300 flex items-center gap-1 cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
            Pick for me
          </button>
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {MOOD_PRESETS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onBrowseMood(m.id)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#111827] border border-[#1F2D45] hover:border-cyan-400/60 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {m.label}
            </button>
          ))}
        </div>
      </section>

      {/* Picked for You — Compact 3-Column Poster Grid */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-white">Picked for {profile.name}</h2>
          <button
            type="button"
            onClick={onRefreshForYou}
            aria-label="Refresh recommendations"
            className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-slate-300 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Shuffle
          </button>
        </div>

        {loadingCatalog && pickedGrid.length === 0 ? (
          <div className="grid grid-cols-3 gap-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="aspect-[2/3] rounded-xl bg-[#111827] animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2.5">
            {pickedGrid.map((item) => (
              <PhonePosterCard
                key={item.id}
                item={item}
                state={itemStates[item.id]}
                onOpen={onOpenItem}
              />
            ))}
          </div>
        )}
      </section>

      {/* Trending Now — Compact 3-Column Poster Grid */}
      {trendingGrid.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-white">Trending Now</h2>
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="min-h-[38px] px-2 text-xs font-medium text-cyan-300 cursor-pointer"
            >
              See all
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {trendingGrid.map((item) => (
              <PhonePosterCard
                key={item.id}
                item={item}
                state={itemStates[item.id]}
                onOpen={onOpenItem}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
